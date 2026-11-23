import Image from "next/image";
export function CourtPhoto({
  surface = "quick",
  alt,
  priority = false,
}: {
  surface?: "clay" | "quick";
  alt: string;
  priority?: boolean;
}) {
  return (
    <div className={`court-photo court-photo-${surface}`}>
      <Image
        src={
          surface === "clay"
            ? "/images/pista-terra-panoramic.webp"
            : "/images/pista-quick-panoramic.webp"
        }
        alt={alt}
        fill
        priority={priority}
        sizes={priority ? "100vw" : "(max-width: 800px) 100vw, 65vw"}
      />
    </div>
  );
}
