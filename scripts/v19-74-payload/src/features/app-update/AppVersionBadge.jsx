import { RELEASE_VERSION } from './releaseVersion.js';

/* global __PIXELALBUM_BUILD_ID__ */
const buildId = typeof __PIXELALBUM_BUILD_ID__ === 'string' ? __PIXELALBUM_BUILD_ID__ : '';

export default function AppVersionBadge() {
  const label = `V${RELEASE_VERSION}`;
  return <div className="sd-version-badge"
    aria-label={`Phiên bản đang chạy ${label}`}
    title={`PixelAlbum ${label}${buildId ? ' · Build: ' + buildId : ''}`}>
    <small>Phiên bản</small>
    <strong>{label}</strong>
  </div>;
}
