import { Group, Mesh, SRGBColorSpace } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { kinds } from './constants'
import { loadPack, unpackGoods } from './web-assets'
import type { Kind } from './rules'

// Six stable URLs for the lifetime of the shop, reused on every dispatch.
const photos = new Map<Kind, string>()
export const photo = (kind: Kind) => photos.get(kind)!

async function loadPhotos() {
  const images = unpackGoods(await loadPack('photos'))
  await Promise.all(kinds.map(async (kind, i) => {
    const image = new Image()
    image.src = URL.createObjectURL(new Blob([images[i]], { type: 'image/webp' }))
    await image.decode()
    photos.set(kind, image.src)
  }))
}

async function loadModels() {
  const loader = new GLTFLoader()
  const files = unpackGoods(await loadPack('models'))
  const models = new Map<Kind, Group>()
  await Promise.all(
    kinds.map(async (kind, i) => {
      const { scene } = await loader.parseAsync(files[i], '')
      scene.name = kind
      scene.traverse((object) => {
        if (!(object instanceof Mesh)) return
        object.castShadow = true
        object.receiveShadow = true
        if (!object.material.map) throw new Error('Missing model texture for ' + kind)
        object.material.map.colorSpace = SRGBColorSpace
        object.material.map.anisotropy = 4
      })
      models.set(kind, scene)
    }),
  )
  return models
}

export async function loadGoods(): Promise<(kind: Kind) => Group> {
  const [models] = await Promise.all([loadModels(), loadPhotos()])
  // Three's Object3D.clone shares geometry, material and texture references.
  return (kind) => models.get(kind)!.clone()
}
