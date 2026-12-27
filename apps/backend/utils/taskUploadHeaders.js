// Types the browser shows as media or plain text. Any other task attachment or chat file is sent as a download.
// nginx serves the same folders itself: keep this list equal to the maps in nginx_configs/.
const INLINE_EXTENSIONS = /\.(png|jpe?g|gif|webp|avif|bmp|ico|heic|heif|pdf|txt|mp4|m4v|mov|webm|weba|mp3|m4a|aac|ogg|oga|opus|wav)$/i;
const TASK_FOLDERS = /[\\/]uploads[\\/]((dev-)?tasks|conversations[\\/]files)[\\/]/;

const setDownloadHeaders = (res, filePath) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (!INLINE_EXTENSIONS.test(filePath)) {
    res.setHeader('Content-Disposition', 'attachment');
  }
};

const setTaskUploadHeaders = (res, filePath) => {
  if (TASK_FOLDERS.test(filePath)) setDownloadHeaders(res, filePath);
};

module.exports = { setDownloadHeaders, setTaskUploadHeaders };
