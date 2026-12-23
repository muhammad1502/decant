import { Archive, type ArchiveCompression, type ArchiveFormat } from 'libarchive.js'
import type { Format } from '../formats'
import type { Settings } from '../settings'
import type { Stage } from './fetch'

// The library looks for its wasm file beside its worker, so both are served from one folder.
Archive.init({ workerUrl: new URL(import.meta.env.BASE_URL + 'libarchive/worker-bundle.js', location.href).href })

/** libarchive.js accepts a password when it writes a ZIP and then ignores it, so locked ones are made here. */
async function lockedZip(files: { file: File; pathname: string }[], password: string) {
  const { BlobReader, Uint8ArrayWriter, ZipWriter, configure } = await import('@zip.js/zip.js/lib/zip-core-native.js')
  configure({ useWebWorkers: false })
  const zip = new ZipWriter(new Uint8ArrayWriter(), { password, encryptionStrength: 3 })
  for (const f of files) await zip.add(f.pathname, new BlobReader(f.file))
  return zip.close()
}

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
    if (to.id === 'zip' && s.password) return await lockedZip(files, s.password)
    const [format, compression] = to.writer.split(':') as [ArchiveFormat, ArchiveCompression]
    // The library returns nothing when asked for no outer compression, so it is added and taken off again.
    const plain = compression === ('none' as ArchiveCompression)
    const out = await Archive.write({ files, outputFileName: `out.${to.exts[0]}`, format, compression: plain ? ('gzip' as ArchiveCompression) : compression, passphrase: null })
    const body = plain ? new Response(out.stream().pipeThrough(new DecompressionStream('gzip'))) : out
    return new Uint8Array(await body.arrayBuffer())
  } finally {
    await archive.close()
  }
}
