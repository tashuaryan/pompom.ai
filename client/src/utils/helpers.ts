export function createId(): string {
  return`${Date.now()}-${Math.random().toString(36).slice(2, 9)}`
}

export function formatDate(date: Date | string): string {
  const parsedDate = new Date(date)

  if (Number.isNaN(parsedDate.getTime())) {
    return 'Invalid date'
  }

  return parsedDate.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  })
}

export function formatDateTime(date: Date | string): string {
  const parsedDate = new Date(date)

  if (Number.isNaN(parsedDate.getTime())) {
    return 'Invalid date'
  }

  return parsedDate.toLocaleString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
}

export function getRelativeTime(date: Date | string): string {
  const parsedDate = new Date(date)
  const now = Date.now()

  if (Number.isNaN(parsedDate.getTime())) {
    return 'Unknown'
  }

  const difference = now - parsedDate.getTime()
  const seconds = Math.floor(difference / 1000)
  const minutes = Math.floor(seconds / 60)
  const hours = Math.floor(minutes / 60)
  const days = Math.floor(hours / 24)

  if (seconds < 60 && seconds >= 0) {
    return 'Just now'
  }

  if (minutes < 60 && minutes >= 0) {
    return `${minutes}m ago`
  }

  if (hours < 24 && hours >= 0) {
    return `${hours}h ago`
  }

  if (days < 7 && days >= 0) {
    return `${days}d ago`
  }

  return formatDate(parsedDate)
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) {
    return '0 Bytes'
  }

  if (bytes === 0) {
    return '0 Bytes'
  }

  const units = ['Bytes', 'KB', 'MB', 'GB', 'TB']
  const index = Math.min(
    Math.floor(Math.log(bytes) / Math.log(1024)),
    units.length - 1
  )

  const size = bytes / Math.pow(1024, index)

  return`${size.toFixed(index === 0 ? 0 : 2)} ${units[index]}`
}

export function calculateProgress(
  completed: number,
  total: number
): number {
  if (total <= 0) {
    return 0
  }

  const progress = (completed / total) * 100

  return Math.min(100, Math.max(0, Math.round(progress)))
}

export function truncateText(
  text: string,
  maxLength: number
): string {
  if (maxLength <= 0) {
    return ''
  }

  if (text.length <= maxLength) {
    return text
  }

  return `${text.slice(0, maxLength).trimEnd()}...`
}

export function getFileExtension(filename: string): string {
  const lastDot = filename.lastIndexOf('.')

  if (lastDot <= 0 || lastDot === filename.length - 1) {
    return ''
  }

  return filename.slice(lastDot + 1).toLowerCase()
}

export function downloadTextFile(
  filename: string,
  content: string,
  mimeType = 'text/plain'
): void {
  const blob = new Blob([content], { type: mimeType })
  const url = URL.createObjectURL(blob)

  const link = document.createElement('a')
  link.href = url
  link.download = filename

  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)

  URL.revokeObjectURL(url)
}

export function groupBy<T, K extends string | number>(
  items: T[],
  getKey: (item: T) => K
): Record<K, T[]> {
  return items.reduce((groups, item) => {
    const key = getKey(item)

    if (!groups[key]) {
      groups[key] = []
    }

    groups[key].push(item)

    return groups
  }, {} as Record<K, T[]>)
}