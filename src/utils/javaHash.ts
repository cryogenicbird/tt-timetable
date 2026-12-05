/** 与 Java String.hashCode() 一致的 32 位哈希，用于课表版本（baseVersion）比对 */
export const javaStringHash = (s: string): number => {
  let h = 0;
  for (let i = 0; i < s.length; i++) {
    h = (Math.imul(31, h) + s.charCodeAt(i)) | 0;
  }
  return h;
};
