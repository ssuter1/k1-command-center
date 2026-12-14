import { Image } from "lucide-react";

export interface Thumbnail {
  width: number;
  height: number;
  mime: string;
  base64: string;
}

export default function PrintThumbnail({
  thumbnail
}: {
  thumbnail?: Thumbnail | null;
}) {
  const valid = thumbnail &&
    ["image/png", "image/jpeg"].includes(thumbnail.mime);

  return (
    <div className="print-thumbnail">
      {valid ? (
        <img
          src={`data:${thumbnail.mime};base64,${thumbnail.base64}`}
          alt="Sliced model preview"
        />
      ) : (
        <div className="thumbnail-placeholder">
          <Image size={32} />
          <small>No preview</small>
        </div>
      )}
    </div>
  );
}
