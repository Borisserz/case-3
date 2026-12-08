/** The photo chip appears only when a photo is attached or the message asks for one. */

const PHOTO_ASK = /фото|картин|иллюстрац|изображен/i;

export function asksForPhoto(text: string): boolean {
  return PHOTO_ASK.test(text || "");
}

const GENERATE_PHOTO =
  /(?:сделай|сделать|нарисуй|нарисовать|сгенерируй|сгенерировать|создай|создать|покажи)\s+(?:мне\s+)?(?:нов\w+\s+)?(?:фото|фотк\w*|картин\w*|изображен\w*|иллюстрац\w*)/i;

const ABOUT_PICTURE =
  /(?:что|как)\s+(?:это\s+|тут\s+|здесь\s+|там\s+)?(?:на\s+)?(?:этом\s+|этой\s+)?(?:фото|фотк|картин|изображен|снимк)/i;

/** Toast about the drawing service. A question about an attached frame is not that service. */
export function shouldWarnImageService(text: string, attached: number): boolean {
  if (attached > 0 && !GENERATE_PHOTO.test(text || "")) return false;
  if (ABOUT_PICTURE.test(text || "")) return false;
  return asksForPhoto(text);
}

export function photoLimitChip(args: {
  text: string;
  attached: number;
  maxImages: number;
  forbidImages: boolean;
  showLimits: boolean;
}): string | null {
  if (args.attached > 0) return `фото ×${args.attached}`;
  if (!args.showLimits || !asksForPhoto(args.text)) return null;
  if (args.forbidImages) return "без фото";
  return `≤${Math.max(args.maxImages, 0)} фото`;
}
