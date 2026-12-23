import { Archive, type ArchiveCompression, type ArchiveFormat } from 'libarchive.js'
import type { Format } from '../formats'
import type { Settings } from '../settings'
import type { Stage } from './fetch'

// The library looks for its wasm file beside its worker, so both are served from one folder.
Archive.init({ workerUrl: new URL(import.meta.env.BASE_URL + 'libarchive/worker-bundle.js', location.href).href })

export async function convertArchive(file: File, to: Format, s: Settings, stage: Stage, signal: AbortSignal): Promise<Uint8Array> {
  stage('Unpacking')
  const archive = await Archive.open(file)
  try {
    if (await archive.hasEncryptedData()) {
      if (!s.openWith) throw new Error('This archive is locked. Enter its password under “To open” in the settings.')
      await archive.usePassword(s.openWith)
    }
    let count = 0
    try {
      await archive.extractFiles(() => stage(`Unpacking, ${++count} ${count === 1 ? 'file' : 'files'}`))
    } catch (e) {
      throw new Error(s.openWith ? 'That password did not open the archive.' : `This archive could not be unpacked. ${(e as Error)?.message ?? 'It may be damaged.'}`)
    }
    signal.throwIfAborted()
    const files = (await archive.getFilesArray()).filter((f) => f.file instanceof File).map((f) => ({ file: f.file, pathname: f.path + f.file.name }))
    if (!files.length) throw new Error('This archive is empty.')
    stage('Packing')
    const [format, compression] = to.writer.split(':') as [ArchiveFormat, ArchiveCompression]
    // The library returns nothing when asked for no outer compression, so it is added and taken off again.
    const plain = compression === ('none' as ArchiveCompression)
    const out = await Archive.write({ files, outputFileName: `out.${to.exts[0]}`, format, compression: plain ? ('gzip' as ArchiveCompression) : compression, passphrase: s.password || null })
    const body = plain ? new Response(out.stream().pipeThrough(new DecompressionStream('gzip'))) : out
    return new Uint8Array(await body.arrayBuffer())
  } finally {
    await archive.close()
  }
}
