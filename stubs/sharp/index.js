// @xenova/transformers imports sharp for image models. Lumen only runs Whisper
// (audio), so this stand-in avoids shipping sharp and its libvips binaries.
module.exports = function sharp() {
  throw new Error('Image processing is not available in Lumen')
}
