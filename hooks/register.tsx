import type { Register, ThemeColors, ThemeSetArgs } from 'claude-code'

import { makeColors } from './make-colors.js'
import { SCENE } from './scene.js'

// Peaceful Pond, dark only: near-black with an aubergine undertone, and a pond
// seen from above where block-ASCII fish swim under drifting lily pads.
const { theme, problems } = makeColors({
  label: 'Peaceful Pond',
  only: 'dark',
  roles: { accent: '#5B8CFF', danger: '#FF4D7A', success: '#3DFFB0', warning: '#FFC857', pro: '#B9A3FF' },
  dark: {
    gray: {
      anchors: {
        'surface-0': '#07050B',
        'surface-1': '#0D0A13',
        'surface-2': '#120E19',
        'surface-3': '#16121F',
        'text-primary': '#F4F1FA',
        'text-secondary': '#C9C1D9',
        'text-muted': '#9C92AF',
      },
    },
  },
})

const colors: ThemeColors = {
  ...theme,
  inputs: {
    ...theme.inputs,
    dark: {
      ...theme.inputs?.dark,
      'bg-user-message': '#1A1526' as const,
      'text-user-message': '#F4F1FA' as const,
    },
  },
}

const LOOK: ThemeSetArgs = {
  colors,
  backdrop: { scene: 'pool', glass: { blur: 20, tint: '#07050B', opacity: 0.6 } },
  style: {
    Heading: { fontWeight: 'semibold', letterSpacing: -0.4 },
    // Frosted bubble, as in the Lio Studio reference.
    UserMessage: {
      backgroundColor: '#1A1526',
      color: '#F4F1FA',
      borderColor: '#FFFFFF24',
      borderWidth: 1,
      radius: 16,
      paddingX: 18,
      paddingY: 12,
      shadow: { x: 0, y: 8, blur: 24, color: '#00000059' },
    },
    ToolUse: {
      color: '#C9C1D9',
      fontFamily: ['mono'],
      backgroundColor: '#110D18',
      borderColor: '#FFFFFF14',
      borderWidth: 1,
      radius: 10,
      paddingX: 10,
    },
  },
}

// How many prompts have been sent, which the shader watches: each new count
// sends a ripple out from the prompt box. Kept to the shader's range, 0 to 7.
let drops = 0

export const register: Register = on => {
  on('prompt.submit', ($, e, next) => {
    drops = (drops + 1) % 8
    $.ui.invalidate('ui.render')
    return next(e)
  })

  on('session.start', async ($, e, next) => {
    const unpainted = problems.find(line => line.startsWith("Desktop won't paint"))

    if (unpainted !== undefined) {
      $.ui.toast(unpainted)
    }

    let set
    try {
      set = await $.theme.set(LOOK)
    } catch (error) {
      $.ui.log(String(error))
      set = await $.theme.set({ colors, backdrop: LOOK.backdrop })
    }

    if (!set.isDrawn) {
      $.ui.status(set.reason)
    }

    return next(e)
  })

  // The still scene is the finished look (mobile, Reduce Motion, no GPU); on
  // desktop the fish pond shader plays over it.
  on('ui.render', { component: 'Backdrop' }, ($, e, next) => {
    if (e.surface !== 'desktop' && e.surface !== 'mobile') {
      return next(e)
    }
    if (e.props.scene !== 'pool') {
      return next(e)
    }

    const { Shader, Svg } = $.ui.resolve(e)

    return (
      <Shader module="./ascii.ts" values={{ drops }}>
        <Svg
          source={SCENE}
          alt="A dark pond seen from above, where fish drawn in character blocks swim under lily pads in flower"
        />
      </Shader>
    )
  })
}
