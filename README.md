# Peaceful Pond

A theme for the Claude desktop app. Your conversations sit over a dark pond seen from above: koi and carp drawn in character blocks swim, dart and play in it (a Kohaku, a Showa, an Asagi and a common carp), and lily pads with pink and white water lilies drift on the surface. Each time you send a prompt, a soft ripple spreads out from the prompt box. The app keeps its own panels readable over frosted glass.

It is dark only. On mobile, with Reduce Motion, or with no GPU, it shows the still dark water instead of the animation. The terminal and editor extensions don't draw themes.

## Install

In a terminal:

```bash
claude plugin marketplace add LouisAvisse/peaceful-pond
claude plugin install peaceful-pond@peaceful-pond
```

Then open a new session in the desktop app, or run `/reload-plugins` in an open one.

## Remove

```bash
claude plugin disable peaceful-pond@peaceful-pond
```

## How it works

`hooks/register.tsx` sets the colors and the frosted glass when a session starts. `hooks/ascii.ts` is the animated pond, a shader in the `claude-code/shader` language. Each fish is simulated from frame to frame: its head swims forward and steers away from the others, and its body is a chain whose joints can only bend so far, so it sways and never folds.
