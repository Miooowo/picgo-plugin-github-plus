import { galleryItemsToInsert, removeRemoteFiles, repoPathFromItem, shouldDeleteRemote, syncRemoteGallery } from '../lib/gallerySync'

const config = {
  repo: 'Miooowo/miowo_photobed',
  branch: 'main',
  path: 'probably_stolen/',
  token: 'token',
  customUrl: 'https://cdn.jsdelivr.net/gh/Miooowo/miowo_photobed@main'
}

describe('galleryItemsToInsert', () => {
  it('adds only remote images whose url is not already in the gallery', () => {
    const remote = [
      {
        repoPath: 'probably_stolen/original/a.png',
        sha: 's1',
        imgUrl: 'https://cdn.jsdelivr.net/gh/Miooowo/miowo_photobed@main/probably_stolen/original/a.png'
      },
      {
        repoPath: 'probably_stolen/large/b.webp',
        sha: 's2',
        imgUrl: 'https://cdn.jsdelivr.net/gh/Miooowo/miowo_photobed@main/probably_stolen/large/b.webp'
      }
    ]
    const existing = [{
      imgUrl: 'https://cdn.jsdelivr.net/gh/Miooowo/miowo_photobed@main/probably_stolen/original/a.png?x=1',
      type: 'github'
    }]
    const added = galleryItemsToInsert(remote, existing, () => 'new-id')
    expect(added).toHaveLength(1)
    expect(added[0]).toMatchObject({
      fileName: 'b.webp',
      extname: '.webp',
      imgUrl: remote[1].imgUrl,
      type: 'githubPlus',
      id: 'new-id',
      sha: 's2',
      repoPath: 'probably_stolen/large/b.webp'
    })
  })

  it('reads the data array returned by PicGo 3 galleryDB.get', () => {
    const added = galleryItemsToInsert([{
      repoPath: 'probably_stolen/a.png',
      sha: 's1',
      imgUrl: 'https://cdn.example/a.png'
    }, {
      repoPath: 'probably_stolen/b.png',
      sha: 's2',
      imgUrl: 'https://cdn.example/b.png'
    }], {
      total: 1,
      data: [{ imgUrl: 'https://cdn.example/a.png' }]
    }, () => 'id-1')
    expect(added.map(item => item.fileName)).toEqual(['b.png'])
  })
})

describe('repoPathFromItem', () => {
  it('keeps an explicit repo path', () => {
    expect(repoPathFromItem({
      repoPath: 'probably_stolen/original/a.png',
      imgUrl: '',
      fileName: 'a.png'
    }, config)).toBe('probably_stolen/original/a.png')
  })

  it('reads the path from a jsDelivr url', () => {
    expect(repoPathFromItem({
      imgUrl: 'https://cdn.jsdelivr.net/gh/Miooowo/miowo_photobed@main/probably_stolen/original/%E9%B1%BC.png',
      fileName: '鱼.png'
    }, config)).toBe('probably_stolen/original/鱼.png')
  })

  it('reads the path from a raw GitHub url', () => {
    expect(repoPathFromItem({
      imgUrl: 'https://raw.githubusercontent.com/Miooowo/miowo_photobed/main/probably_stolen/large/a.webp',
      fileName: 'a.webp'
    }, { ...config, customUrl: '' })).toBe('probably_stolen/large/a.webp')
  })

  it('joins the configured directory and file name', () => {
    expect(repoPathFromItem({
      imgUrl: 'https://example.com/unknown.png',
      fileName: 'a.png'
    }, config)).toBe('probably_stolen/a.png')
  })
})

describe('syncRemoteGallery', () => {
  it('inserts only images missing from the gallery', async () => {
    const inserted = []
    const result = await syncRemoteGallery({
      blobs: [
        { path: 'probably_stolen/a.png', sha: '1' },
        { path: 'probably_stolen/b.png', sha: '2' }
      ],
      toUrl: (repoPath) => `https://cdn.example/${repoPath}`,
      gallery: [{ imgUrl: 'https://cdn.example/probably_stolen/a.png', type: 'github' }],
      insertMany: async (items) => { inserted.push(...items) },
      createId: () => 'id'
    })
    expect(result).toEqual({ added: 1, remote: 2 })
    expect(inserted[0].repoPath).toBe('probably_stolen/b.png')
  })
})

describe('removeRemoteFiles', () => {
  it('restores the gallery item when the remote delete fails', async () => {
    const restored = []
    const result = await removeRemoteFiles([
      { type: 'githubPlus', imgUrl: '', fileName: 'a.png', repoPath: 'probably_stolen/a.png', id: '1' },
      { type: 'picgo-cloud', imgUrl: 'https://example/x.png', fileName: 'x.png' }
    ], config, {
      deleteRepoFile: async () => { throw new Error('denied') },
      insert: async (file) => { restored.push(file) }
    })
    expect(result).toEqual({ failed: 1, deleted: 0 })
    expect(restored).toHaveLength(1)
    expect(restored[0].id).toBe('1')
  })

  it('treats a missing remote file as already deleted', async () => {
    const restored = []
    const result = await removeRemoteFiles([
      { type: 'github', imgUrl: '', fileName: 'a.png', repoPath: 'probably_stolen/a.png' }
    ], config, {
      deleteRepoFile: async () => {
        const error = new Error('Not Found') as any
        error.status = 404
        throw error
      },
      insert: async (file) => { restored.push(file) }
    })
    expect(result).toEqual({ failed: 0, deleted: 1 })
    expect(restored).toHaveLength(0)
  })
})

describe('shouldDeleteRemote', () => {
  it('deletes github and githubPlus gallery items only', () => {
    expect(shouldDeleteRemote({ type: 'githubPlus' })).toBe(true)
    expect(shouldDeleteRemote({ type: 'github' })).toBe(true)
    expect(shouldDeleteRemote({ type: 'picgo-cloud' })).toBe(false)
  })
})
