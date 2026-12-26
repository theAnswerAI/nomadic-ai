'use client';
import { Printer } from 'lucide-react';

export default function PrintButton({ label = 'Print One-Sheet' }: { label?: string }) {
  return (
    <button className="btn sm primary" onClick={() => window.print()}><Printer size={14} /> {label}</button>
  );
}
