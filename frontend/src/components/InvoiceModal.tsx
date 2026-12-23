import React from 'react';
import { useDistributor, Invoice } from '../context/DistributorContext';
import { Printer, Download, X } from 'lucide-react';

interface Props {
  invoice: Invoice | null;
  onClose: () => void;
}

export const InvoiceModal: React.FC<Props> = ({ invoice, onClose }) => {
  const { findRetailer, findProduct, orders } = useDistributor();

  if (!invoice) return null;

  const retailer = findRetailer(invoice.retailerId);
  const order = orders.find(o => o.id === invoice.orderId);
  const product = order ? findProduct(order.sku) : undefined;

  const rate = product?.price || 0;
  const qty = order?.qty || 0;
  const subtotal = rate * qty;
  const cgst = subtotal * 0.025;
  const sgst = subtotal * 0.025;
  const grandTotal = subtotal + cgst + sgst;

  const downloadPDF = async () => {
    const el = document.getElementById('invoice-doc-node');
    if (!el) return;
    try {
      // Large libraries, so only people who download a PDF fetch them.
      const [{ default: html2canvas }, { jsPDF }] = await Promise.all([import('html2canvas'), import('jspdf')]);
      const canvas = await html2canvas(el, { scale: 2 });
      const imgData = canvas.toDataURL('image/png');
      const pdf = new jsPDF('p', 'mm', 'a4');
      const pdfWidth = pdf.internal.pageSize.getWidth();
      const pdfHeight = (canvas.height * pdfWidth) / canvas.width;
      pdf.addImage(imgData, 'PNG', 0, 0, pdfWidth, pdfHeight);
      pdf.save(`${invoice.id}.pdf`);
    } catch (err) {
      console.error('PDF export failed:', err);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="fixed inset-0 bg-black/50 z-[200] flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white w-full max-w-2xl rounded-sm shadow-2xl overflow-hidden border border-slate-300">
        {/* Toolbar */}
        <div className="flex items-center justify-between px-6 py-3.5 border-b border-[var(--line)] bg-[#FCFCFA]">
          <span className="display font-semibold text-sm">Tax Invoice Preview</span>
          <div className="flex items-center gap-2">
            <button
              onClick={downloadPDF}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-[var(--ink)] text-white text-xs mono rounded-sm hover:bg-slate-800 transition-colors"
            >
              <Download size={13} />
              Download PDF
            </button>
            <button
              onClick={handlePrint}
              className="flex items-center gap-1.5 px-3 py-1.5 border border-[var(--line)] text-xs mono rounded-sm hover:bg-slate-100 transition-colors"
            >
              <Printer size={13} />
              Print
            </button>
            <button
              onClick={onClose}
              className="p-1.5 text-slate-500 hover:text-black transition-colors"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Printable / Renderable Invoice Document */}
        <div id="invoice-doc-node" className="light-island p-8 text-[var(--ink)] bg-white text-xs leading-relaxed">
          {/* Header */}
          <div className="flex justify-between items-start border-b-2 border-[var(--ink)] pb-4 mb-6">
            <div>
              <div className="display font-bold text-xl tracking-tight">SHREE GANESH DISTRIBUTORS</div>
              <div className="text-[11px] text-slate-600 mt-1">
                Plot 14, Yeshwanthpur Industrial Area, Bengaluru, KA 560022<br />
                GSTIN: 29AABCS9876E1Z4 · Phone: +91 80 2345 6789
              </div>
            </div>
            <div className="text-right text-[11px] text-slate-600 space-y-0.5">
              <div><b className="mono text-black text-sm">{invoice.id}</b></div>
              <div>Date: <span className="mono font-semibold">{invoice.date}</span></div>
              <div>Due Date: <span className="mono font-semibold">{invoice.dueDate}</span></div>
              <div className="mt-1">
                Status: <span className={`mono font-bold px-2 py-0.5 rounded-sm ${invoice.status === 'paid' ? 'bg-green-100 text-green-800' : 'bg-amber-100 text-amber-800'}`}>
                  {invoice.status.toUpperCase()}
                </span>
              </div>
            </div>
          </div>

          {/* Parties */}
          <div className="grid grid-cols-2 gap-6 mb-6">
            <div>
              <div className="mono text-[10px] uppercase text-slate-400 font-bold mb-1 tracking-wider">BILLED TO (RETAILER)</div>
              <div className="font-semibold text-sm">{retailer?.name || 'Retailer Store'}</div>
              <div className="text-slate-600 text-[11px] mt-0.5">{retailer?.address}</div>
              <div className="mono text-[11px] mt-1 text-slate-700">GSTIN: {retailer?.gstin}</div>
            </div>
            <div>
              <div className="mono text-[10px] uppercase text-slate-400 font-bold mb-1 tracking-wider">ORDER REFERENCE</div>
              <div className="mono font-semibold text-sm">{order?.id}</div>
              <div className="text-slate-600 text-[11px] mt-0.5">Payment Terms: {retailer?.mode.toUpperCase()}</div>
              <div className="mono text-[11px] mt-1 text-slate-700">Manufacturer: {product?.manufacturer}</div>
            </div>
          </div>

          {/* Table */}
          <table className="w-full border-collapse mb-6 text-left">
            <thead>
              <tr className="border-b-1.5 border-[var(--ink)] mono text-[10px] text-slate-500 uppercase">
                <th className="py-2">Item Description</th>
                <th className="py-2">HSN</th>
                <th className="py-2 text-right">Qty</th>
                <th className="py-2 text-right">Rate</th>
                <th className="py-2 text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              <tr>
                <td className="py-2.5 font-medium">{product?.name} ({product?.sku})</td>
                <td className="py-2.5 mono">{product?.hsn}</td>
                <td className="py-2.5 text-right mono">{qty}</td>
                <td className="py-2.5 text-right mono">₹{rate.toLocaleString()}</td>
                <td className="py-2.5 text-right mono font-semibold">₹{subtotal.toLocaleString()}</td>
              </tr>
            </tbody>
          </table>

          {/* Totals */}
          <div className="flex justify-end mb-6">
            <div className="w-64 space-y-1.5 text-[11px]">
              <div className="flex justify-between text-slate-600">
                <span>Subtotal:</span>
                <span className="mono">₹{subtotal.toLocaleString()}</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>CGST (2.5%):</span>
                <span className="mono">₹{cgst.toLocaleString()}</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>SGST (2.5%):</span>
                <span className="mono">₹{sgst.toLocaleString()}</span>
              </div>
              <div className="flex justify-between font-bold text-sm border-t-2 border-[var(--ink)] pt-2 text-[var(--ink)]">
                <span>Grand Total:</span>
                <span className="mono">₹{grandTotal.toLocaleString()}</span>
              </div>
            </div>
          </div>

          {/* Footer */}
          <div className="border-t border-slate-200 pt-4 text-[10px] text-slate-500 leading-relaxed">
            <b>Terms & Conditions:</b> Goods once sold will not be taken back unless verified as transit damage.<br />
            Payment is due strictly as per agreed terms. Certified that particulars given above are true and correct.
          </div>
        </div>
      </div>
    </div>
  );
};
