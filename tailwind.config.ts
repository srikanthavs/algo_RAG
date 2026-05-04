import type { Config } from 'tailwindcss';

const config: Config = {
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        navy: '#0B1F3A',
        teal: {
          DEFAULT: '#00BFA6',
          50: '#e6faf7',
          100: '#b3f0e9',
          200: '#80e6db',
          300: '#4ddccd',
          400: '#1ad2bf',
          500: '#00BFA6',
          600: '#009985',
          700: '#007363',
          800: '#004d42',
          900: '#002621',
        },
      },
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
      },
    },
  },
  plugins: [],
};

export default config;
