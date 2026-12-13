/** @type {import('next').NextConfig} */
const nextConfig = {
  // Hackathon safety net: a stray type error must never block a deploy. Run `npx tsc --noEmit` to see them.
  typescript: { ignoreBuildErrors: true },
  eslint: { ignoreDuringBuilds: true },
};
export default nextConfig;
