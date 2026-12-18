export interface OcrProgress {
  status: string
  progress: number
}

export function translateOcrStatus(status: string): string {
  const key = status.toLowerCase()
  if (key.includes('loading tesseract core')) return '正在加载本地识别核心…'
  if (key.includes('loading language traineddata')) return '正在加载本地中文模型…'
  if (key.includes('initializing api')) return '正在准备识别…'
  if (key.includes('initializing tesseract')) return '正在初始化识别引擎…'
  if (key.includes('recognizing text')) return '正在识别图片中的姓名…'
  return '正在处理图片…'
}

async function loadImageElement(file: File): Promise<ImageBitmap | HTMLImageElement> {
  if (typeof createImageBitmap === 'function') {
    try {
      return await createImageBitmap(file)
    } catch {
      /* fallback to Image */
    }
  }
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      URL.revokeObjectURL(url)
      resolve(img)
    }
    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('无法读取图片文件'))
    }
    img.src = url
  })
}

/** 将花名册图片缩放并转为高对比灰度图，提高本机中文识别准确度。 */
export async function prepareImageForOcr(file: File): Promise<HTMLCanvasElement> {
  const source = await loadImageElement(file)
  const width = 'naturalWidth' in source ? source.naturalWidth : source.width
  const height = 'naturalHeight' in source ? source.naturalHeight : source.height
  if (!width || !height) throw new Error('图片尺寸无效')
  const longest = Math.max(width, height)
  const maxSide = 2200
  const minSide = 1600
  let scale = 1
  if (longest > maxSide) scale = maxSide / longest
  else if (longest < minSide) scale = Math.min(2, minSide / longest)
  const w = Math.max(1, Math.round(width * scale))
  const h = Math.max(1, Math.round(height * scale))
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('无法创建图片处理画布')
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, w, h)
  ctx.drawImage(source, 0, 0, w, h)
  if ('close' in source && typeof source.close === 'function') source.close()

  try {
    const imageData = ctx.getImageData(0, 0, w, h)
    const data = imageData.data
    for (let i = 0; i < data.length; i += 4) {
      const gray = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]
      const adjusted = Math.max(0, Math.min(255, (gray - 128) * 1.22 + 136))
      data[i] = adjusted
      data[i + 1] = adjusted
      data[i + 2] = adjusted
    }
    ctx.putImageData(imageData, 0, 0)
  } catch {
    /* 画布读取受限时保留原图 */
  }
  return canvas
}
