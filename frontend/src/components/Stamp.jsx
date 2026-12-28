// OneTap company seal: round, ink-blue, with the bolt in the middle. Pure SVG so it prints sharp.
import { TOP, BOT } from './ui';

export default function Stamp({ size = 132, date, ink = '#1F3A93', rotate = -9 }) {
  const id = `st${Math.round(size)}`;
  return (
    <svg viewBox="0 0 200 200" width={size} height={size} role="img" aria-label="Chivera Technologies Ltd company seal" style={{ transform: `rotate(${rotate}deg)`, flex: 'none' }}>
      <defs>
        <path id={`${id}-top`} d="M 30 100 A 70 70 0 0 1 170 100" />
        <path id={`${id}-bot`} d="M 26 100 A 74 74 0 0 0 174 100" />
        <filter id={`${id}-ink`} x="-5%" y="-5%" width="110%" height="110%">
          <feTurbulence type="fractalNoise" baseFrequency="1.1" numOctaves="1" seed="7" result="n" />
          <feColorMatrix in="n" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -0.7 1.12" result="speck" />
          <feComposite in="SourceGraphic" in2="speck" operator="in" />
        </filter>
      </defs>
      <g fill="none" stroke={ink} filter={`url(#${id}-ink)`} opacity="0.95">
        <circle cx="100" cy="100" r="96" strokeWidth="5" />
        <circle cx="100" cy="100" r="88" strokeWidth="2" />
        <circle cx="100" cy="100" r="52" strokeWidth="2" />
        <g fill={ink} stroke="none" fontFamily="'Bricolage Grotesque Variable', system-ui, sans-serif" fontWeight="800">
          <text fontSize="15.5" letterSpacing="2.2"><textPath href={`#${id}-top`} startOffset="50%" textAnchor="middle">CHIVERA TECHNOLOGIES LTD</textPath></text>
          <text fontSize="13" letterSpacing="2.4" dominantBaseline="hanging"><textPath href={`#${id}-bot`} startOffset="50%" textAnchor="middle">ONETAP · RC 9306790</textPath></text>
          <circle cx="23" cy="100" r="3" /><circle cx="177" cy="100" r="3" />
          <path d={`${TOP} ${BOT}`} transform="translate(77 62) scale(0.46)" />
          <text x="100" y="125" fontSize="10.5" letterSpacing="1.6" textAnchor="middle">STATEMENT</text>
          {date && <text x="100" y="139" fontSize="9" letterSpacing="0.8" textAnchor="middle" fontWeight="700">{date}</text>}
        </g>
      </g>
    </svg>
  );
}
