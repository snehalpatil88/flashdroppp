export default {
  content: ['./index.html','./src/**/*.{js,ts,jsx,tsx}'],
  theme: { extend: {
    fontFamily: { sans: ['Inter','sans-serif'], display: ['Syne','sans-serif'], mono: ['JetBrains Mono','monospace'] },
    colors: { brand: { 50:'#fff7ed',100:'#ffedd5',400:'#fb923c',500:'#f97316',600:'#ea580c',700:'#c2410c' } }
  }},
  plugins: []
}
