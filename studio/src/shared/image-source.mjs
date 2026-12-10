export const isRasterAsset = (path) => /\.(webp|png|jpe?g)$/i.test(path);
const suffix = '.image-source';
export const imageSourcePath = (path) => path + suffix;
export const assetFromImageSource = (path) => path.endsWith(suffix) && isRasterAsset(path.slice(0, -suffix.length))
  ? path.slice(0, -suffix.length) : null;
