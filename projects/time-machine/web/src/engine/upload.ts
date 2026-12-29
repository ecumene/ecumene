import * as THREE from "three";

/*
 * What goes to the graphics card need not be kept here as well, and phones stop a page that takes much more than a gigabyte. A shape or picture sent with these two can not
 * be read, changed or sent again. If the connection to the card is lost, the page starts afresh, see engine.ts.
 */

/** Give the memory of a list back at once. Only forgotten, it waits until the browser next tidies up, and a phone may have stopped the page by then. (Up to iOS 17.3 it does wait.) */
function free(a: ArrayBufferView) {
  if (a.byteLength === a.buffer.byteLength) (a.buffer as ArrayBuffer).transfer?.(0);
}

/** Let go of a shape's numbers once the card has them. For a batch, only when it is full and every shape in it knows its bounding sphere. */
export function sendShape<T extends THREE.BufferGeometry>(g: T): T {
  if (!g.boundingSphere) g.computeBoundingSphere();
  // An empty list of the same kind stays, because drawing a batch asks for the kind.
  for (const a of [g.index, ...Object.values(g.attributes)] as (THREE.BufferAttribute | null)[])
    a?.onUpload(function (this: THREE.BufferAttribute) {
      const was = this.array;
      this.array = new (was.constructor as Uint8ArrayConstructor)(0);
      free(was);
    });
  return g;
}
/** Let go of a picture's pixels once the card has them. */
export function sendPicture<T extends THREE.DataTexture | THREE.DataArrayTexture>(t: T): T {
  t.onUpdate = () => {
    const im = t.image as { data: ArrayBufferView | null },
      was = im.data;
    im.data = null;
    if (was) free(was);
  };
  return t;
}

/** Numbers of 16 bits. Most phones can not smooth between the 32-bit ones in a picture, and show black. */
export function halves(from: ArrayLike<number>, to = new Uint16Array(from.length)) {
  for (let i = 0; i < from.length; i++) to[i] = THREE.DataUtils.toHalfFloat(from[i]);
  return to;
}
