// A planned page-media image with its caption: rendered in a section's aside
// column (or wide, wherever the section places it). The plan's alt/caption
// wording is kept verbatim; the file lives under /images/.
export function MediaFigure({
  src,
  alt,
  caption,
  width,
  height,
}: {
  src: string;
  alt: string;
  caption: string;
  width: number;
  height: number;
}) {
  return (
    <figure className="media-figure">
      <img src={src} alt={alt} width={width} height={height} loading="lazy" decoding="async" />
      <figcaption>{caption}</figcaption>
    </figure>
  );
}
