/** @type {import('next').NextConfig} */
const nextConfig = {
  experimental: {
    serverComponentsExternalPackages: [
      'chromadb',
      'pdf-parse',
      'mammoth',
      'officeparser',
      'xlsx',
      'jszip',
    ],
  },
};

module.exports = nextConfig;
