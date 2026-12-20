import Category from "../model/Category.js";

// Returns the given category ids PLUS every descendant (children, grandchildren, ...).
// Ryans menu is 3 levels deep (Top menu -> group -> item), so one-level lookup is not enough.
export const withDescendants = async (ids = []) => {
  const seen = new Set(ids.map(String));
  let frontier = [...seen];
  while (frontier.length) {
    const kids = await Category.find({ $or: [{ parent: { $in: frontier } }, { alsoUnder: { $in: frontier } }] }).select("_id").lean();
    frontier = [];
    for (const k of kids) {
      const id = String(k._id);
      if (!seen.has(id)) {
        seen.add(id);
        frontier.push(id);
      }
    }
  }
  return [...seen];
};

// Keep department landing pages focused on products, not their accessory subtrees.
export const withCatalogDescendants = async (ids = []) => {
  const descendants = await withDescendants(ids);
  const roots = await Category.find({ _id: { $in: ids }, parent: null }).select("_id").lean();
  if (!roots.length) return descendants;

  const accessoryBranches = await Category.find({
    $and: [
      {
        $or: [
          { parent: { $in: roots.map((category) => category._id) } },
          { alsoUnder: { $in: roots.map((category) => category._id) } },
        ],
      },
      { $or: [{ name: /accessor/i }, { slug: /accessor/i }] },
    ],
  }).select("_id").lean();
  if (!accessoryBranches.length) return descendants;

  const accessoryIds = new Set(await withDescendants(accessoryBranches.map((category) => category._id)));
  return descendants.filter((id) => !accessoryIds.has(id));
};
