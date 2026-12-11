// The still scene under the shader (and alone on mobile, under Reduce Motion or
// with no GPU): the dark water of the pond, with a faint dot screen.
export const SCENE = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 1000" preserveAspectRatio="xMidYMid slice">
<defs><pattern id="dots" width="10" height="11" patternUnits="userSpaceOnUse"><rect x="4" y="5" width="1" height="1" fill="#B4A9CC" fill-opacity="0.12"/></pattern></defs>
<rect x="0" y="0" width="1600" height="1000" fill="#07050B"/>
<rect x="0" y="0" width="1600" height="1000" fill="url(#dots)"/>
</svg>`
