// react-useanimations ships no type declarations for its animation files, which fails the type check during `next build`.
declare module "react-useanimations/lib/plusToX" {
  const animation: { animationData: object; [key: string]: unknown };
  export default animation;
}
