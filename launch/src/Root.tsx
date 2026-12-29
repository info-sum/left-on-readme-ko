import { Composition, Still } from 'remotion'
import { CARDS, GALLERY, GalleryCard, LastCard } from './Gallery.tsx'
import { FPS, framesOf, Launch } from './Launch.tsx'
import { LOOP } from './story.ts'
import { THUMBNAIL_SECONDS, Thumbnail } from './Thumbnail.tsx'

const THUMBNAIL_FPS = 25

export const Root = () => (
  <>
    <Composition
      id="Launch"
      component={Launch}
      width={1920}
      height={1080}
      fps={FPS}
      durationInFrames={framesOf()}
    />
    {/* The shape of the gallery of Product Hunt. */}
    <Composition
      id="Loop"
      component={Launch}
      width={1920}
      height={1149}
      fps={FPS}
      durationInFrames={framesOf(LOOP)}
      defaultProps={{ only: LOOP }}
    />
    <Composition
      id="Thumbnail"
      component={Thumbnail}
      width={480}
      height={480}
      fps={THUMBNAIL_FPS}
      durationInFrames={Math.round(THUMBNAIL_SECONDS * THUMBNAIL_FPS)}
    />
    {CARDS.map((card) => (
      <Still
        key={card.id}
        id={`card-${card.id}`}
        component={GalleryCard}
        {...GALLERY}
        defaultProps={card}
      />
    ))}
    <Still id="card-last" component={LastCard} {...GALLERY} />
  </>
)
