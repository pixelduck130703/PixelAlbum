// V19.48 - Đồng bộ source video với khung hình xuất và âm thanh.
// Chỉ dùng cho đường xuất video có tư liệu đầu vào là VIDEO; không đổi hiệu ứng ảnh.

/**
 * Video đầu vào phải được giải mã sẵn và trở lại đầu clip trước khi MediaRecorder bắt đầu.
 * Seek tối đa MỘT lần khi khởi tạo, tuyệt đối không seek 30 lần/giây trong vòng render.
 */
export async function prepareVideoForSmoothExport(video) {
  if (!video || video.tagName !== 'VIDEO') return;
  video.pause();
  video.muted = true;           // Giữ video gốc im lặng như luồng xuất hiện tại.
  video.defaultMuted = true;
  video.playsInline = true;
  video.loop = true;            // Clip ngắn hơn voice vẫn lặp liên tục, không nhảy seek mỗi frame.
  video.playbackRate = 1;

  const before = Number(video.currentTime) || 0;
  if (Math.abs(before) <= 0.015) return;

  // Đặt listener trước khi seek; có giới hạn đợi để không treo render.
  await new Promise((resolve) => {
    let done = false;
    let timeoutId;
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(timeoutId);
      video.removeEventListener('seeked', finish);
      video.removeEventListener('error', finish);
      resolve();
    };
    video.addEventListener('seeked', finish, { once: true });
    video.addEventListener('error', finish, { once: true });
    timeoutId = setTimeout(finish, 1200);
    try { video.currentTime = 0; } catch (_) { finish(); }
  });
}

/**
 * Vẽ đúng các frame mà trình duyệt giải mã (requestVideoFrameCallback).
 * Khi browser bỏ callback ở tab nền, worker render hiện có sẽ vẽ bù nếu cần.
 * Bỏ qua frame trùng để MediaRecorder không nhận hàng loạt khung hình lặp.
 */
export function createVideoFramePump(video, drawAndCapture, isActive) {
  let stopped = false;
  let callbackId = null;
  let lastMediaTime = Number.NaN;
  let lastPaintWallTime = -Infinity;
  const useRVFC = typeof video.requestVideoFrameCallback === 'function';

  const paintIfNew = (now = performance.now(), metadataTime) => {
    if (stopped || !isActive() || video.readyState < 2) return;
    const mediaTime = Number.isFinite(metadataTime) ? metadataTime : Number(video.currentTime);
    if (!Number.isFinite(mediaTime)) return;
    if (Number.isFinite(lastMediaTime) && Math.abs(mediaTime - lastMediaTime) < 0.0001) return;
    // Nguồn 50/60fps vẫn chỉ vẽ tối đa khoảng 30fps để giảm tải encode Canvas.
    // Giữ nguyên toàn bộ frame nếu nguồn là 24/25/30fps.
    if (Number.isFinite(lastMediaTime) && now - lastPaintWallTime < 29) return;
    lastMediaTime = mediaTime;
    lastPaintWallTime = now;
    drawAndCapture();
  };

  const schedule = () => {
    if (stopped || !isActive() || !useRVFC) return;
    callbackId = video.requestVideoFrameCallback((now, metadata) => {
      callbackId = null;
      paintIfNew(now, metadata?.mediaTime);
      schedule();
    });
  };

  schedule();
  return {
    // Worker cũng tiếp tục cập nhật tiến độ. Chỉ vẽ bù nếu callback video chưa tới.
    onTick(now) {
      if (!useRVFC || now - lastPaintWallTime > 125) {
        paintIfNew(now);
      }
    },
    stop() {
      stopped = true;
      if (callbackId != null && typeof video.cancelVideoFrameCallback === 'function') {
        try { video.cancelVideoFrameCallback(callbackId); } catch (_) { /* Browser đã hủy callback */ }
      }
      callbackId = null;
    },
  };
}
