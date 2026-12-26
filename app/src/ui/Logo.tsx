/** Works at the root of a server and in a folder of one, such as GitHub Pages. */
export function Logo({ size, alt = '' }: { size: number; alt?: string }) {
  return <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt={alt} width={size} height={size} />;
}
