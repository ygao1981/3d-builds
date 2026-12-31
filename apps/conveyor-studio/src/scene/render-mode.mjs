// Optional host integration. No camera, lights, labels or renderer are replaced.
// Caller owns the grid and parcel layer. Re-apply after adding/removing nodes.
export function applyRenderMode(mode, {models, grid, parcels, motion}) {
  if (!["engineering","product","simulation"].includes(mode))
    throw new Error("未知三维显示模式");
  const edit = mode === "engineering";
  const running = mode === "simulation";
  for (const group of models.values()) {
    group.traverse(part => {
      if (part.name === "ports" || part.name === "flow") part.visible = edit;
    });
    const highlight = group.getObjectByName("highlight");
    if (highlight && !edit) highlight.visible=false;
  }
  if (grid) grid.visible=edit;
  if (parcels) parcels.group.visible=running;
  if (motion?.mesh) motion.mesh.visible=running;
  return {editable:edit, animate:running};
}
