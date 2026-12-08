// Browser file plumbing. The store produces and consumes text; this moves it in and
// out of the browser.

// Hands the browser a file to save.
//
// Takes a blob rather than text, because a spreadsheet is bytes and not a string. The
// object URL, the synthetic anchor and the revoke are here once: they were written for the
// class template, and a second copy for a second kind of file is a second place to forget
// the revoke.
export function downloadBlob(fileName: string, blob: Blob): void {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = fileName
  a.rel = 'noopener'
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => {
    URL.revokeObjectURL(url)
  }, 1000)
}

export function downloadText(fileName: string, text: string, type = 'application/json'): void {
  downloadBlob(fileName, new Blob([text], { type }))
}

export function readTextFile(file: File): Promise<string> {
  return file.text()
}

// Opens the browser file picker and resolves with the chosen file, or undefined.
export function pickFile(accept: string): Promise<File | undefined> {
  return new Promise((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = accept
    input.onchange = () => {
      resolve(input.files?.[0])
    }
    input.oncancel = () => {
      resolve(undefined)
    }
    input.click()
  })
}
