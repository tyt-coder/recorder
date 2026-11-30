export async function deliver(file,nav=navigator,download=downloadFile) {
  if (nav.canShare?.({files:[file]})) {
    try {await nav.share({files:[file]}); return true}
    catch (error) {if(error.name === 'AbortError') return false}
  }
  download(file)
  return true
}
function downloadFile(file) {
  const link=document.createElement('a'), url=URL.createObjectURL(file)
  link.href=url; link.download=file.name
  document.body.append(link); link.click(); link.remove()
  setTimeout(()=>URL.revokeObjectURL(url),60000)
}