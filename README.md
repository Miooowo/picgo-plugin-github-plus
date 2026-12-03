# picgo-plugin-github-plus

plugin for [PicGo](https://github.com/Molunerfinn/PicGo)

- Pull remote images into the PicGo album (`galleryDB` on PicGo 2.3+, including PicGo 3)
- Delete the remote file when that image is removed from the album

The plugin reads `picBed.githubPlus` when it is configured. Otherwise it uses the active GitHub uploader config (`picBed.github`), so an existing PicGo 3 GitHub setting keeps working.

## Usage

### Config

- repo: repo name, split by '/', eg: `owner/repoName`
- branch: default `master`
- token: github `access token`
- path: file path
- customUrl: used to insead of `https://raw.githubusercontent.com/:owner/:repo/:branch/:path/:filename`, eg: `${customUrl}/path/filename.jpg`
- origin: `github` or `gitee`, default `github`

makesure the `customUrl` can access your `repo`

![](https://zwing.site/imgur/57566062-a7752000-73fa-11e9-99c1-e3a0562bc41d.png)

### Menu

- 同步远程图片: list every image under `path`, including subfolders, and add the ones that are not already in the album. Existing album entries are left in place.

Deleting an album image whose uploader is `githubPlus` or `github` also deletes that file from the repository. If the remote delete fails, the album entry is put back.

## Support gitee

由于`gitee`文件大小有`1mb`限制, 所以超过`1mb`的文件无法通过外链获取

## Related

- [Hyrule](https://github.com/zWingz/Hyrule): A electron app to manage issues and images from github
