// Flash-sale price if active, else discountPrice, else regular price
const isFlashActive = (p) => {
  const f = p.flashSale;
  if (!f || !f.price) return false;
  const now = Date.now();
  return new Date(f.startsAt).getTime() <= now && now <= new Date(f.endsAt).getTime();
};

const effectivePrice = (p) => {
  if (isFlashActive(p)) return p.flashSale.price;
  if (p.discountPrice && p.discountPrice > 0 && p.discountPrice < p.price) return p.discountPrice;
  return p.price;
};

export { effectivePrice, isFlashActive };
