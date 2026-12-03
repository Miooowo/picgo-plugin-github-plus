import { extname } from 'path'
import { pathJoin } from './helper'
import { PluginConfig } from './interface'

export interface RemoteImage {
  repoPath: string
  sha: string
  imgUrl: string
}

export interface GalleryFile {
  repoPath?: string
  imgUrl?: string
  fileName?: string
  type?: string
  sha?: string
  id?: string
  extname?: string
}

function stripQuery (url: string) {
  return (url || '').split('?')[0]
}

function trimSlash (value: string) {
  return (value || '').replace(/\/+$/, '')
}

export function normalizeUrl (url: string) {
  return trimSlash(stripQuery(url))
}

function asGalleryList (existing: GalleryFile[] | { total?: number; data?: GalleryFile[] } | null | undefined): GalleryFile[] {
  if (Array.isArray(existing)) return existing
  if (existing && Array.isArray(existing.data)) return existing.data
  return []
}

export function galleryItemsToInsert (
  remote: RemoteImage[],
  existing: GalleryFile[] | { total?: number; data?: GalleryFile[] } | null | undefined,
  createId: () => string
) {
  const known = new Set(asGalleryList(existing).map(item => normalizeUrl(item.imgUrl || '')))
  return remote
    .filter(item => item.imgUrl && !known.has(normalizeUrl(item.imgUrl)))
    .map(item => {
      const fileName = item.repoPath.split('/').pop() || item.repoPath
      return {
        fileName,
        extname: extname(fileName),
        imgUrl: item.imgUrl,
        type: 'githubPlus',
        id: createId(),
        sha: item.sha,
        repoPath: item.repoPath,
        createdAt: Date.now(),
        updatedAt: Date.now()
      }
    })
}

export function repoPathFromItem (item: GalleryFile, config: PluginConfig) {
  if (item.repoPath) return item.repoPath.replace(/\\/g, '/')
  const clean = stripQuery(item.imgUrl || '')
  const custom = trimSlash(config.customUrl || '')
  if (custom && (clean === custom || clean.startsWith(custom + '/'))) {
    return decodeURIComponent(clean.slice(custom.length).replace(/^\//, ''))
  }
  const parts = (config.repo || '').split('/')
  const owner = parts[0]
  const repo = parts[1]
  const branch = config.branch || 'master'
  if (owner && repo) {
    const raw = `https://raw.githubusercontent.com/${owner}/${repo}/${branch}/`
    if (clean.startsWith(raw)) return decodeURIComponent(clean.slice(raw.length))
    const cdn = `https://cdn.jsdelivr.net/gh/${owner}/${repo}@${branch}/`
    if (clean.startsWith(cdn)) return decodeURIComponent(clean.slice(cdn.length))
  }
  const base = (config.path || '').replace(/^\/+|\/+$/g, '')
  const name = (item.fileName || '').replace(/\\/g, '/')
  if (!name) return base
  if (!base || name === base || name.startsWith(base + '/')) return name
  return pathJoin(base, name)
}

export function shouldDeleteRemote (item: GalleryFile) {
  return item.type === 'githubPlus' || item.type === 'github'
}

export function isImagePath (filePath: string) {
  return /\.(png|jpe?g|gif|webp|bmp|avif)$/i.test(filePath)
}

export async function syncRemoteGallery (options: {
  blobs: { path: string; sha: string }[]
  toUrl: (repoPath: string) => string
  gallery: GalleryFile[] | { total?: number; data?: GalleryFile[] }
  insertMany: (items: GalleryFile[]) => Promise<unknown>
  createId?: () => string
}) {
  let next = 0
  const createId = options.createId || (() => {
    next += 1
    return `github-plus-${Date.now().toString(16)}-${next}`
  })
  const remote = options.blobs.map(blob => ({
    repoPath: blob.path,
    sha: blob.sha,
    imgUrl: options.toUrl(blob.path)
  }))
  const items = galleryItemsToInsert(remote, options.gallery, createId)
  if (items.length > 0) await options.insertMany(items)
  return { added: items.length, remote: remote.length }
}

export async function removeRemoteFiles (
  files: GalleryFile[],
  config: PluginConfig,
  deps: {
    deleteRepoFile: (repoPath: string) => Promise<void>
    insert: (file: GalleryFile) => Promise<unknown>
  }
) {
  const targets = (files || []).filter(shouldDeleteRemote)
  const failed: GalleryFile[] = []
  for (let i = 0; i < targets.length; i++) {
    const file = targets[i]
    const repoPath = repoPathFromItem(file, config)
    if (!repoPath) {
      failed.push(file)
      continue
    }
    try {
      await deps.deleteRepoFile(repoPath)
    } catch (error) {
      const status = error && (error as { status?: number }).status
      if (status === 404) continue
      failed.push(file)
    }
  }
  for (let i = 0; i < failed.length; i++) {
    await deps.insert(failed[i])
  }
  return { failed: failed.length, deleted: targets.length - failed.length }
}

export function isUnderBasePath (filePath: string, basePath: string) {
  const base = (basePath || '').replace(/^\/+|\/+$/g, '')
  const file = (filePath || '').replace(/\\/g, '/').replace(/^\/+/, '')
  if (!base) return true
  return file === base || file.startsWith(base + '/')
}
