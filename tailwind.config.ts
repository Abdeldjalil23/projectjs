import type { Config } from "tailwindcss";
import tailwindcssAnimate from "tailwindcss-animate";

export default {
	darkMode: ["class"],
	content: [
		"./pages/**/*.{ts,tsx}",
		"./components/**/*.{ts,tsx}",
		"./app/**/*.{ts,tsx}",
		"./src/**/*.{ts,tsx}",
	],
	prefix: "",
	theme: {
		container: {
			center: true,
			padding: '2rem',
			screens: {
				'2xl': '1400px'
			}
		},
		extend: {
			colors: {
				border: 'hsl(var(--border))',
				input: 'hsl(var(--input))',
				ring: 'hsl(var(--ring))',
				background: 'hsl(var(--background))',
				foreground: 'hsl(var(--foreground))',
				primary: {
					DEFAULT: 'hsl(var(--primary))',
					foreground: 'hsl(var(--primary-foreground))'
				},
				secondary: {
					DEFAULT: 'hsl(var(--secondary))',
					foreground: 'hsl(var(--secondary-foreground))'
				},
				destructive: {
					DEFAULT: 'hsl(var(--destructive))',
					foreground: 'hsl(var(--destructive-foreground))'
				},
				muted: {
					DEFAULT: 'hsl(var(--muted))',
					foreground: 'hsl(var(--muted-foreground))'
				},
				accent: {
					DEFAULT: 'hsl(var(--accent))',
					foreground: 'hsl(var(--accent-foreground))'
				},
				popover: {
					DEFAULT: 'hsl(var(--popover))',
					foreground: 'hsl(var(--popover-foreground))'
				},
				card: {
					DEFAULT: 'hsl(var(--card))',
					foreground: 'hsl(var(--card-foreground))'
				},
				sidebar: {
					DEFAULT: 'hsl(var(--sidebar-background))',
					foreground: 'hsl(var(--sidebar-foreground))',
					primary: 'hsl(var(--sidebar-primary))',
					'primary-foreground': 'hsl(var(--sidebar-primary-foreground))',
					accent: 'hsl(var(--sidebar-accent))',
					'accent-foreground': 'hsl(var(--sidebar-accent-foreground))',
					border: 'hsl(var(--sidebar-border))',
					ring: 'hsl(var(--sidebar-ring))'
				},
				medsuite: {
					// Brand colour of the chosen theme (Sonatrach orange by default), see src/index.css.
					primary: 'hsl(var(--medsuite-primary) / <alpha-value>)',
					secondary: 'hsl(var(--medsuite-secondary) / <alpha-value>)',  // Light shade for secondary elements
					accent: 'hsl(var(--medsuite-accent) / <alpha-value>)',        // Darker shade for accents
					light: '#FFFFFF',      // White
					dark: '#000000',       // Black
					success: '#4CAF50',    // Keeping success color
					warning: '#FFC107',    // Keeping warning color
					error: '#F44336',      // Keeping error color
					gray: '#718096'        // Keeping gray color
				}
			},
			borderRadius: {
				// Cards and panels: rounder than the controls inside them.
				card: '1.375rem',
				lg: 'var(--radius)',
				md: 'calc(var(--radius) - 2px)',
				sm: 'calc(var(--radius) - 4px)'
			},
			boxShadow: {
				// A soft, warm shadow under cards; a deeper one for what floats (menus, the side menu).
				soft: '0 1px 2px rgb(40 24 8 / 0.04), 0 18px 40px -22px rgb(40 24 8 / 0.18)',
				float: '0 30px 60px -30px rgb(0 0 0 / 0.45)',
				glow: '0 12px 24px -10px hsl(var(--brand) / 0.85)',
			},
			keyframes: {
				'accordion-down': {
					from: {
						height: '0'
					},
					to: {
						height: 'var(--radix-accordion-content-height)'
					}
				},
				'accordion-up': {
					from: {
						height: 'var(--radix-accordion-content-height)'
					},
					to: {
						height: '0'
					}
				},
				'fade-in': {
					'0%': {
						opacity: '0',
						transform: 'translateY(10px)'
					},
					'100%': {
						opacity: '1',
						transform: 'translateY(0)'
					}
				},
				'pulse-soft': {
					'0%, 100%': {
						opacity: '1'
					},
					'50%': {
						opacity: '0.8'
					}
				}
			},
			animation: {
				'accordion-down': 'accordion-down 0.2s ease-out',
				'accordion-up': 'accordion-up 0.2s ease-out',
				'fade-in': 'fade-in 0.3s ease-out',
				'pulse-soft': 'pulse-soft 3s infinite ease-in-out'
			},
			fontFamily: {
				// Latin letters use Montserrat, Arabic letters Tajawal, as on sonatrach.com (both bundled).
				sans: ['Montserrat', 'Tajawal', 'sans-serif'],
				heading: ['Montserrat', 'Tajawal', 'sans-serif']
			}
		}
	},
	plugins: [tailwindcssAnimate],
} satisfies Config;
