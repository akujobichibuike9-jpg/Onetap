// OneTap company seal: round, ink-blue, with the bolt in the middle. Pure SVG so it prints sharp.
import { TOP, BOT } from './ui';

export default function Stamp({ size = 132, date, ink = '#1F3A93', rotate = -9 }) {
  const id = `st${Math.round(size)}`;
  return (
    <svg viewBox="0 0 200 200" width={size} height={size} role="img" aria-label="Chivera Technologies Ltd company seal" style={{ transform: `rotate(${rotate}deg)`, flex: 'none' }}>
      <defs>
        <path id={`${id}-top`} d="M 34.75 130.43 A 72 72 0 1 1 165.25 130.43" />
        <path id={`${id}-bot`} d="M 44.8 146.3 A 72 72 0 0 0 155.2 146.3" />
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
          <text fontSize="14" letterSpacing="1.5"><textPath href={`#${id}-top`} startOffset="50%" textAnchor="middle">CHIVERA TECHNOLOGIES LTD</textPath></text>
          <text fontSize="12" letterSpacing="2" dominantBaseline="hanging"><textPath href={`#${id}-bot`} startOffset="50%" textAnchor="middle">RC 9306790</textPath></text>
          <circle cx="39.3" cy="138.7" r="2.6" /><circle cx="160.7" cy="138.7" r="2.6" />
          <path d={`${TOP} ${BOT}`} transform="translate(79 56) scale(0.42)" />
          <text x="100" y="117" fontSize="13" letterSpacing="1.2" textAnchor="middle">ONETAP</text>
          <text x="100" y="130" fontSize="7.5" letterSpacing="1.4" textAnchor="middle">STATEMENT</text>
          {date && <text x="100" y="142" fontSize="8" letterSpacing="0.6" textAnchor="middle" fontWeight="700">{date}</text>}
        </g>
      </g>
    </svg>
  );
}
