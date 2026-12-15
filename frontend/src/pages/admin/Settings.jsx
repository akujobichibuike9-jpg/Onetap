import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Btn, TopBar } from '../../components/ui';
import { useAdmin, naira, num, ago } from './data';
import { Card, SwitchRow, Switch, Confirm, Seg } from './kit';

const SERVICES = [
  ['airtime_enabled', 'Airtime'], ['data_enabled', 'Data'], ['electricity_enabled', 'Electricity'], ['cable_enabled', 'Cable TV'],
  ['betting_enabled', 'Betting'], ['education_enabled', 'Exam PINs'], ['giftcards_enabled', 'Gift cards'], ['international_enabled', 'International top-up'],
  ['sms_enabled', 'Virtual numbers'], ['sms_pro_enabled', 'Numbers Pro'], ['kyc_enabled', 'KYC checks'], ['dollarcard_enabled', 'Dollar card'],
];
const MARKUPS = [['airtime_markup', 'Airtime'], ['data_markup', 'Data'], ['electricity_markup', 'Electricity'], ['cable_markup', 'Cable TV'], ['betting_markup', 'Betting'], ['education_markup', 'Exam PINs'], ['giftcard_markup', 'Gift cards'], ['international_markup', 'Intl top-up']];

function NumField({ label, value, onChange, prefix, suffix }) {
  return (
    <label style={{ display: 'block' }}>
      <span className="lbl" style={{ marginBottom: 6 }}>{label}</span>
      <span className="fld g" style={{ height: 50, borderRadius: 16 }}>
        {prefix && <span style={{ fontWeight: 800 }}>{prefix}</span>}
        <input inputMode="decimal" value={value ?? ''} onChange={(e) => onChange(e.target.value.replace(/[^\d.]/g, ''))} style={{ fontSize: 16 }} />
        {suffix && <span style={{ fontWeight: 800, paddingRight: 10 }}>{suffix}</span>}
      </span>
    </label>
  );
}

export default function Settings() {
  const nav = useNavigate();
  const { system, pricing, rates, call, patch, say } = useAdmin();
  const [sys, setSys] = useState(system);
  const [price, setPrice] = useState(pricing);
  const [guard, setGuard] = useState(null);
  const [busy, setBusy] = useState('');
  const [manual, setManual] = useState('');
  useEffect(() => setSys(system), [system]);
  useEffect(() => setPrice(pricing), [pricing]);
  useEffect(() => { if (rates?.manualRates?.NGN) setManual(String(rates.manualRates.NGN)); }, [rates]);

  const save = async (changes, label = 'Saved.') => {
    const next = { ...sys, ...changes };
    setSys(next);
    try { const r = await call('/settings/system', { method: 'PUT', body: { settings: next } }); patch({ system: r.settings || r.status || next }); say(label); }
    catch (e) { setSys(sys); say(e.message, true); }
  };
  const flip = (k) => save({ [k]: !sys[k] }, 'Updated.');
  const saveGroup = async (keys, label) => { setBusy(label); await save(Object.fromEntries(keys.map((k) => [k, num(sys[k])])), `${label} saved.`); setBusy(''); };
  const savePricing = async () => {
    setBusy('pricing');
    const p = Object.fromEntries(Object.entries(price).map(([k, v]) => [k, typeof v === 'string' ? num(v) : v]));
    try { await call('/settings/pricing', { method: 'PUT', body: { pricing: p } }); patch({ pricing: p }); say('Prices saved.'); } catch (e) { say(e.message, true); }
    setBusy('');
  };
  const rate = async (body, msg) => {
    setBusy('rate');
    try { await call(body ? '/exchange-rates' : '/exchange-rates/refresh', { method: 'POST', body }); const r = await call('/exchange-rates'); patch({ rates: r }); say(msg); } catch (e) { say(e.message, true); }
    setBusy('');
  };
  const set = (k) => (v) => setSys((s) => ({ ...s, [k]: v }));

  return (
    <>
      <TopBar title="Settings" onBack={() => nav('/admin/more')} />
      <div className="agrid" style={{ marginTop: 16 }}>
        <Card title="System">
          <p style={{ fontSize: 13, fontWeight: 600, opacity: 0.75, marginTop: -6 }}>These need the admin password.</p>
          <SwitchRow title="Maintenance mode" sub={sys.maintenance_mode ? 'On: users see the maintenance screen' : 'Off: app is open'} on={sys.maintenance_mode} onChange={() => setGuard('maintenance')} />
          <SwitchRow title="Payments" sub={sys.payment_enabled === false ? 'Off: no one can fund or buy' : 'On'} on={sys.payment_enabled !== false} onChange={() => setGuard('payment')} last />
        </Card>

        <Card title="Services">
          {SERVICES.map(([k, l], i) => (
            <SwitchRow key={k} title={l} on={sys[k] !== false} onChange={() => save({ [k]: sys[k] === false }, `${l} ${sys[k] === false ? 'on' : 'off'}.`)} last={i === SERVICES.length - 1}
              sub={k === 'dollarcard_enabled' ? 'Old card is a stub with no real card behind it. Keep off until the new provider is live.' : undefined} />
          ))}
        </Card>

        <Card title="Profit markup" right={<Btn className="small" loading={busy === 'pricing'} onClick={savePricing}>Save</Btn>}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0,1fr))', gap: 10 }}>
            {MARKUPS.map(([k, l]) => <NumField key={k} label={l} value={price[k]} suffix="%" onChange={(v) => setPrice((p) => ({ ...p, [k]: v }))} />)}
            <NumField label="KYC profit" value={price.kyc_profit} prefix="₦" onChange={(v) => setPrice((p) => ({ ...p, kyc_profit: v }))} />
          </div>
        </Card>

        <Card title="Bonuses" right={<Btn className="small" loading={busy === 'Bonuses'} onClick={() => saveGroup(['welcome_bonus_amount', 'funding_bonus_percent', 'first_deposit_minimum', 'first_deposit_bonus_amount'], 'Bonuses')}>Save</Btn>}>
          <SwitchRow title="Welcome bonus" sub="New users get money when they sign up" on={sys.welcome_bonus_enabled} onChange={() => flip('welcome_bonus_enabled')} />
          {sys.welcome_bonus_enabled && <div style={{ padding: '10px 0' }}><NumField label="Amount" prefix="₦" value={sys.welcome_bonus_amount} onChange={set('welcome_bonus_amount')} /></div>}
          <SwitchRow title="Funding bonus" sub="Extra % on every deposit" on={sys.funding_bonus_enabled} onChange={() => flip('funding_bonus_enabled')} />
          {sys.funding_bonus_enabled && <div style={{ padding: '10px 0' }}><NumField label="Percent" suffix="%" value={sys.funding_bonus_percent} onChange={set('funding_bonus_percent')} /></div>}
          <SwitchRow title="First deposit bonus" sub="Unlocks only after their first deposit (anti-fraud)" on={sys.first_deposit_bonus_enabled} onChange={() => flip('first_deposit_bonus_enabled')} last={!sys.first_deposit_bonus_enabled} />
          {sys.first_deposit_bonus_enabled && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0,1fr))', gap: 10, paddingTop: 10 }}>
              <NumField label="Minimum deposit" prefix="₦" value={sys.first_deposit_minimum} onChange={set('first_deposit_minimum')} />
              <NumField label="Bonus" prefix="₦" value={sys.first_deposit_bonus_amount} onChange={set('first_deposit_bonus_amount')} />
            </div>
          )}
        </Card>

        <Card title="Security">
          <SwitchRow title="One account per network" sub={sys.ip_restriction_enabled !== false ? 'On: blocks multiple accounts from one IP' : 'Off: anyone can make many accounts'} on={sys.ip_restriction_enabled !== false} onChange={() => save({ ip_restriction_enabled: sys.ip_restriction_enabled === false })} />
          <SwitchRow title="One account per device" sub={sys.fingerprint_restriction_enabled !== false ? 'On: stops VPN workarounds' : 'Off'} on={sys.fingerprint_restriction_enabled !== false} onChange={() => save({ fingerprint_restriction_enabled: sys.fingerprint_restriction_enabled === false })} last />
        </Card>

        <Card title="Virtual numbers" right={<Btn className="small" loading={busy === 'Numbers'} onClick={() => saveGroup(['sms_markup_percent', 'sms_pro_markup_percent'], 'Numbers')}>Save</Btn>}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0,1fr))', gap: 10 }}>
            <NumField label="Numbers markup" suffix="%" value={sys.sms_markup_percent} onChange={set('sms_markup_percent')} />
            <NumField label="Numbers Pro markup" suffix="%" value={sys.sms_pro_markup_percent} onChange={set('sms_pro_markup_percent')} />
          </div>
        </Card>

        <Card title="Exchange rate" right={<Btn className="small ghost g" loading={busy === 'rate'} onClick={() => rate(null, 'Rates refreshed.')}>Refresh</Btn>}>
          <p className="num" style={{ fontSize: 34, fontWeight: 800, letterSpacing: '-0.04em' }}>$1 = {naira(rates?.rates?.NGN)}</p>
          <p style={{ fontSize: 13, fontWeight: 600, opacity: 0.75 }}>{rates?.mode === 'manual' ? 'Manual rate' : 'Live rate'}{rates?.lastUpdate ? ` · updated ${ago(rates.lastUpdate)}` : ''}</p>
          <div style={{ marginTop: 12 }}><Seg value={rates?.mode || 'auto'} onChange={(m) => rate(m === 'manual' && manual ? { mode: m, rates: { NGN: num(manual) } } : { mode: m }, `Using ${m === 'manual' ? 'your rate' : 'the live rate'}.`)} options={[['auto', 'Live'], ['manual', 'Manual']]} /></div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end', marginTop: 12 }}>
            <div style={{ flex: 1 }}><NumField label="Your rate for $1" prefix="₦" value={manual} onChange={setManual} /></div>
            <Btn className="small" disabled={!num(manual)} loading={busy === 'rate'} onClick={() => rate({ mode: 'manual', rates: { NGN: num(manual) } }, 'Manual rate saved.')} style={{ height: 50 }}>Use</Btn>
          </div>
        </Card>

        <Card title="Dollar card (old)" right={<Btn className="small" loading={busy === 'Card'} onClick={() => saveGroup(['card_funding_min', 'card_funding_max', 'card_creation_fee', 'card_funding_fee_percent'], 'Card')}>Save</Btn>}>
          <p style={{ fontSize: 13, fontWeight: 700, color: '#B3261E', marginTop: -6 }}>Stub only. Users are sent to “coming soon”.</p>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 0' }}><span style={{ fontWeight: 700 }}>Require KYC</span><Switch on={sys.card_requires_kyc !== false} onChange={() => save({ card_requires_kyc: sys.card_requires_kyc === false })} label="Require KYC" /></div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0,1fr))', gap: 10 }}>
            <NumField label="Min funding" prefix="₦" value={sys.card_funding_min} onChange={set('card_funding_min')} />
            <NumField label="Max funding" prefix="₦" value={sys.card_funding_max} onChange={set('card_funding_max')} />
            <NumField label="Creation fee" prefix="₦" value={sys.card_creation_fee} onChange={set('card_creation_fee')} />
            <NumField label="Funding fee" suffix="%" value={sys.card_funding_fee_percent} onChange={set('card_funding_fee_percent')} />
          </div>
        </Card>
      </div>

      <Confirm open={!!guard} onClose={() => setGuard(null)} password danger={guard === 'payment' && sys.payment_enabled !== false || guard === 'maintenance' && !sys.maintenance_mode}
        title={guard === 'maintenance' ? (sys.maintenance_mode ? 'Turn maintenance off?' : 'Turn maintenance on?') : (sys.payment_enabled === false ? 'Turn payments back on?' : 'Turn payments off?')}
        body={guard === 'maintenance' ? (sys.maintenance_mode ? 'The app opens for everyone again.' : 'Everyone except admin sees the maintenance screen.') : (sys.payment_enabled === false ? 'Users can fund and buy again.' : 'No one can fund their wallet or buy anything.')}
        action="Confirm"
        onConfirm={async (pw) => {
          const next = guard === 'maintenance' ? { ...sys, maintenance_mode: !sys.maintenance_mode } : { ...sys, payment_enabled: sys.payment_enabled === false };
          const r = await call('/settings/system', { method: 'PUT', body: { password: pw, action: guard, status: next } });
          patch({ system: r.status || r.settings || next }); say('Updated.');
        }} />
    </>
  );
}
