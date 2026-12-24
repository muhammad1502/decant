import { FileIcon } from './file-icon'
import { Icon } from './motion'
import { isApp } from './store'

export const CLEANABLE = 'image/*,video/mp4,video/quicktime,video/3gpp,.heic,.heif,.avif,.tif,.tiff,.bmp,.ico,.mp4,.m4v,.mov,.3gp,.3g2'

/** The place for taking hidden details out of photos and videos, apart from converting. */
export function CleanPage({ open }: { open: (accept?: string, to?: string) => void }) {
  const choose = () => open(CLEANABLE, 'clean')
  return (
    <section className="hero" aria-labelledby="title">
      <h1 id="title">{isApp ? 'Clean' : 'What do your photos give away?'}</h1>
      <div className="start" onClick={choose}>
        <div className="fan fan-two" aria-hidden="true"><FileIcon family="image" /><FileIcon family="video" /></div>
        <button type="button" className="button" onClick={(e) => { e.stopPropagation(); choose() }}><Icon name="plus" />Choose photos or videos</button>
        <p className="start-hint">or drop them here</p>
      </div>
      <p className="promise"><Icon name="lock" />Your files never leave this device</p>
      <div className="clean-list">
        <h2 className="group-title">What Clean takes out</h2>
        <dl className="group">
          <div><dt>Location</dt><dd>GPS position and place names.</dd></div>
          <div><dt>Camera and dates</dt><dd>Model, lens, serial numbers, and when it was taken.</dd></div>
          <div><dt>Author and AI data</dt><dd>Names, captions, prompts and Content Credentials.</dd></div>
          <div><dt>Hidden pictures</dt><dd>Small previews that can show what you cropped away.</dd></div>
        </dl>
        <h2 className="group-title">What it can’t take out</h2>
        <dl className="group">
          <div><dt>What the picture shows</dt><dd>Faces, signs and screens stay. So do watermarks hidden in the pixels, such as Google SynthID.</dd></div>
        </dl>
      </div>
    </section>
  )
}
