import picgo from 'picgo'
import { getIns } from './lib/octokit'
import { PluginConfig } from 'picgo/dist/utils/interfaces'
import { getNow } from './lib/helper'
import { removeRemoteFiles, syncRemoteGallery } from './lib/gallerySync'
import { ImgType, PluginConfig as PlusConfig } from './lib/interface'
const PluginName = 'picgo-plugin-github-plus'
const UploaderName = 'githubPlus'
function readHostConfig (ctx: picgo): PlusConfig {
  const uploaderConfig = (ctx as any).uploaderConfig
  const candidates = [
    ctx.getConfig('picBed.githubPlus'),
    uploaderConfig && uploaderConfig.getActiveConfig && uploaderConfig.getActiveConfig('githubPlus'),
    ctx.getConfig('picBed.github')
  ]
  for (let i = 0; i < candidates.length; i++) {
    const item = candidates[i]
    if (item && item.repo && item.token) return item
  }
  throw new Error("Can't find github-plus config")
}

function initOcto (ctx: picgo) {
  return getIns(readHostConfig(ctx))
}

function notic (showNotification: Function, title: string, body?: string) {
  if (typeof showNotification !== 'function') return
  showNotification({
    title: 'GithubPlus: ' + title,
    body
  })
}

const SyncRemoteMenu = {
  label: '同步远程图片',
  async handle (ctx: picgo, guiApi) {
    const notify = guiApi && guiApi.showNotification
    const octokit = initOcto(ctx)
    notic(notify, '正在同步远程图片')
    try {
      const blobs = await octokit.listImageBlobs()
      const gallery = guiApi && guiApi.galleryDB
        ? await guiApi.galleryDB.get()
        : (ctx.getConfig('uploaded') || [])
      const result = await syncRemoteGallery({
        blobs,
        toUrl: (repoPath) => octokit.parseRepoUrl(repoPath),
        gallery: gallery || [],
        insertMany: async (items) => {
          if (guiApi && guiApi.galleryDB) {
            await guiApi.galleryDB.insertMany(items)
            return
          }
          const uploaded = ctx.getConfig('uploaded') || []
          ctx.saveConfig({ uploaded: items.concat(uploaded) })
        }
      })
      notic(notify, '同步完成', `新增 ${result.added} 张，远程共 ${result.remote} 张`)
    } catch (e) {
      ctx.log.error(e)
      notic(notify, '同步失败', e.message)
    }
  }
}

const guiMenu = ctx => {
  return [SyncRemoteMenu]
}

const handle = async (ctx: picgo) => {
  let output = ctx.output
  const octokit = initOcto(ctx)
  const ret = []
  const len = output.length
  let index = 0
  async function up () {
    const img = output[index]
    if (index >= len) return
    if (!img) {
      index++
      return up()
    }
    return octokit
      .upload(img)
      .then(({ imgUrl, sha }) => {
        img.imgUrl = imgUrl
        img.sha = sha
        ret.push(img)
        index++
        return up()
      })
      .catch(e => {
        ctx.log.error(e)
        ctx.emit('notification', {
          title: 'GithubPlus: 上传失败',
          body: e.message,
          text: ''
        })
        index++
        return up()
      })
  }
  await up()
  ctx.saveConfig({
    [PluginName]: {
      lastSync: getNow()
    }
  })
  ctx.output = ret
  return ctx
}

async function onRemove (ctx: picgo, files: ImgType[], guiApi) {
  const notify = guiApi && guiApi.showNotification
  let config: PlusConfig
  try {
    config = readHostConfig(ctx)
  } catch (e) {
    return
  }
  const ins = getIns(config)
  const result = await removeRemoteFiles(files || [], config, {
    deleteRepoFile: (repoPath) => ins.deleteRepoPath(repoPath),
    insert: async (file) => {
      if (guiApi && guiApi.galleryDB) {
        await guiApi.galleryDB.insert(file)
        return
      }
      const uploaded = ctx.getConfig('uploaded') || []
      uploaded.unshift(file)
      ctx.saveConfig({ uploaded })
    }
  })
  if (result.deleted === 0 && result.failed === 0) return
  result.failed && ctx.log.error(new Error(`GithubPlus failed to delete ${result.failed} file(s)`))
  notic(
    notify,
    '删除提示',
    result.failed === 0 ? '已同步删除远程图片' : `删除失败 ${result.failed} 个，已恢复到相册`
  )
}

const config = (ctx: picgo): PluginConfig[] => {
  let userConfig = ctx.getConfig(`picBed.${UploaderName}`)
  if (!userConfig) {
    userConfig = {}
  }
  const conf = [
    {
      name: 'repo',
      type: 'input',
      default: userConfig.repo || '',
      required: true
    },
    {
      name: 'branch',
      type: 'input',
      default: userConfig.branch || 'master',
      required: false
    },
    {
      name: 'token',
      type: 'password',
      default: userConfig.token || '',
      required: true
    },
    {
      name: 'path',
      type: 'input',
      default: userConfig.path || '',
      required: false
    },
    {
      name: 'customUrl',
      type: 'input',
      default: userConfig.customUrl || '',
      required: false
    },
    {
      name: 'origin',
      type: 'list',
      default: userConfig.type || 'github',
      required: true,
      choices: [{
        name: 'github',
        value: 'github'
      }, {
        name: 'gitee',
        value: 'gitee'
      }]
    }
  ]
  return conf
}
const syncConfig = (ctx: picgo): PluginConfig[] => {
  let userConfig = ctx.getConfig(PluginName)
  if (!userConfig) {
    userConfig = {}
  }
  const conf = [
    {
      name: 'lastSync',
      type: 'input',
      default: userConfig.lastSync || '',
      required: false
    }
  ]
  return conf
}

export = (ctx: picgo) => {
  const register = () => {
    // const { githubPlus } = ctx.getConfig('picBed')
    // if (!githubPlus.token) return
    // authenticate(githubPlus.token)
    ctx.helper.uploader.register(UploaderName, { handle, config })
    ctx.on('remove', (files, guiApi) => onRemove(ctx, files, guiApi))
  }
  return {
    register,
    guiMenu, // <-- 在这里注册
    uploader: UploaderName,
    config: syncConfig
  }
}
