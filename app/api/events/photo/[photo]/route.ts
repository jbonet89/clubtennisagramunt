import { eventPhotoBucket, eventPhotoPattern } from "@/lib/club-events";
import { anonymousEventClient } from "@/lib/club-events-server";
import { createClient } from "@/utils/supabase/server";

const types = { jpg: "image/jpeg", png: "image/png", webp: "image/webp" } as const;

export async function GET(_: Request, { params }: { params: Promise<{ photo: string }> }) {
  const { photo } = await params;
  const headers = { "Cache-Control": "private, no-store" };
  if (!eventPhotoPattern.test(photo)) return new Response(null, { status: 404, headers });
  const publicResult = await anonymousEventClient().storage.from(eventPhotoBucket).download(photo);
  let image = publicResult.data;
  if (!image) {
    const supabase = await createClient();
    const { data } = await supabase.auth.getClaims();
    if (data?.claims) image = (await supabase.storage.from(eventPhotoBucket).download(photo)).data;
  }
  if (!image) return new Response(null, { status: 404, headers });
  const extension = photo.split(".").at(-1) as keyof typeof types;
  return new Response(image, { headers: {
    ...headers,
    "Content-Type": types[extension],
    "X-Content-Type-Options": "nosniff",
  } });
}
