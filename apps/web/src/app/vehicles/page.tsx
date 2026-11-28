'use client';

import React, { useEffect, useState } from 'react';
import { Car, Plus, Lock } from 'lucide-react';
import { apiFetch, formatDateTime } from '@/lib/api';
import { StatusBadge } from '@/components/StatusBadge';

export default function VehiclesPage() {
  const [vehicles, setVehicles] = useState<any[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [vin, setVin] = useState('3VW2B7AJ9HM204812');
  const [plate, setPlate] = useState('SIM-9920');
  const [make, setMake] = useState('Volkswagen');
  const [model, setModel] = useState('Jetta SEL');
  const [year, setYear] = useState('2024');
  const [color, setColor] = useState('Slate Gray');
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');

  const load = async () => {
    try {
      const res = await apiFetch<{ vehicles: any[] }>('/api/vehicles');
      setVehicles(res.vehicles);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load vehicles');
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setMsg('');
    try {
      const res = await apiFetch<{ vehicle: any; resolvedExisting: boolean }>('/api/vehicles', {
        method: 'POST',
        body: JSON.stringify({
          vin,
          registrationPlate: plate,
          make,
          model,
          year: Number(year),
          color,
        }),
      });
      setMsg(
        res.resolvedExisting
          ? `VIN resolved via keyed HMAC commitment to existing consortium ref ${res.vehicle.vehicle_ref}.`
          : `Vehicle registered with pseudonymous consortium ref ${res.vehicle.vehicle_ref}. VIN encrypted in private vault.`
      );
      setShowForm(false);
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed');
    }
  };

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Vehicle Reference Registry</h1>
          <p className="text-sm text-slate-500">
            Real VINs are encrypted off-chain and resolved via keyed HMAC commitments to opaque <span className="font-mono">vehicle_ref</span> IDs.
          </p>
        </div>
        <button
          onClick={() => setShowForm(!showForm)}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-medium cursor-pointer"
        >
          <Plus className="w-4 h-4" /> Register Vehicle
        </button>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700">
          {error}
        </div>
      )}
      {msg && (
        <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
          {msg}
        </div>
      )}

      {showForm && (
        <form
          onSubmit={handleRegister}
          className="bg-white rounded-xl border border-slate-200 p-5 space-y-4"
        >
          <div className="flex items-center gap-2 text-xs text-slate-600 bg-slate-50 p-2.5 rounded-lg border border-slate-200">
            <Lock className="w-4 h-4 text-teal-600" />
            VIN is never stored in plaintext in the core vehicles table or sent to Avalanche.
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Synthetic VIN (17 chars)</label>
              <input
                value={vin}
                onChange={(e) => setVin(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 font-mono"
                required
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Registration Plate</label>
              <input
                value={plate}
                onChange={(e) => setPlate(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300"
                required
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Make</label>
              <input
                value={make}
                onChange={(e) => setMake(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300"
                required
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Model</label>
              <input
                value={model}
                onChange={(e) => setModel(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300"
                required
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Year</label>
              <input
                type="number"
                value={year}
                onChange={(e) => setYear(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300"
                required
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Color</label>
              <input
                value={color}
                onChange={(e) => setColor(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300"
                required
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="px-3 py-1.5 rounded border border-slate-300 text-xs cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-1.5 rounded bg-slate-900 text-white text-xs font-medium cursor-pointer"
            >
              Resolve & Register
            </button>
          </div>
        </form>
      )}

      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
            <tr>
              <th className="px-5 py-3 font-medium">Consortium Vehicle Ref</th>
              <th className="px-5 py-3 font-medium">Vehicle</th>
              <th className="px-5 py-3 font-medium">Color</th>
              <th className="px-5 py-3 font-medium">Verification</th>
              <th className="px-5 py-3 font-medium">Registered</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {vehicles.map((v) => (
              <tr key={v.id} className="hover:bg-slate-50/70">
                <td className="px-5 py-3 font-mono font-semibold text-teal-700 flex items-center gap-2">
                  <Car className="w-4 h-4 text-slate-400" />
                  {v.vehicle_ref}
                </td>
                <td className="px-5 py-3 font-medium text-slate-900">
                  {v.model_year} {v.make} {v.model}
                </td>
                <td className="px-5 py-3 text-slate-600">{v.color}</td>
                <td className="px-5 py-3">
                  <StatusBadge value={v.verification_state} />
                </td>
                <td className="px-5 py-3 text-slate-500">{formatDateTime(v.created_at)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
