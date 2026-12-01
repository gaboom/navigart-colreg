/**
 * ARPA & Target Telemetry Panel Manager
 * Updates the ARPA data box for the selected target (the alarm banner is driven by app.js).
 */

export class ARPAPanel {
  constructor() {
    this.elemId = document.getElementById('arpa-id');
    this.elemBrg = document.getElementById('arpa-brg');
    this.elemRng = document.getElementById('arpa-rng');
    this.elemCpa = document.getElementById('arpa-cpa');
    this.elemTcpa = document.getElementById('arpa-tcpa');
    this.elemCog = document.getElementById('arpa-cog');
    this.elemSog = document.getElementById('arpa-sog');
    this.elemAspect = document.getElementById('arpa-aspect');
  }

  updateTarget(target) {
    if (!target) return;

    if (this.elemId) this.elemId.textContent = `${target.id.toUpperCase()} (${target.name || 'VESSEL'})`;
    if (this.elemBrg) this.elemBrg.textContent = `${target.bearing.toFixed(1)}°`;
    if (this.elemRng) this.elemRng.textContent = `${target.range.toFixed(2)} NM`;
    if (this.elemCpa) this.elemCpa.textContent = `${target.cpa.toFixed(2)} NM`;
    if (this.elemTcpa) this.elemTcpa.textContent = `${target.tcpa >= 0 ? '+' : ''}${target.tcpa.toFixed(1)} min`;
    if (this.elemCog) this.elemCog.textContent = `${String(Math.round(target.course)).padStart(3, '0')}°`;
    if (this.elemSog) this.elemSog.textContent = `${target.speed.toFixed(1)} kn`;
    if (this.elemAspect && target.aspectStr) this.elemAspect.textContent = target.aspectStr;
  }
}
