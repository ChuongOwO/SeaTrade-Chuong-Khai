import React from 'react';
import { Printer } from 'lucide-react';
import { USER_GUIDE } from '../config/userGuide';

const scrollToSection = (id) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' });

function GuideTask({ title, steps }) {
  return (
    <div className="guide-task">
      <h4 className="font-bold text-slate-900 text-sm mb-2">{title}</h4>
      <ol className="list-decimal pl-5 space-y-1.5 text-sm text-slate-700 leading-relaxed">
        {steps.map(step => <li key={step}>{step}</li>)}
      </ol>
    </div>
  );
}

export default function UserManual() {
  return (
    <div className="page-section">

      <div className="page-header page-header-row">
        <div>
          <h2 className="page-header-title">Hướng Dẫn Sử Dụng</h2>
          <p className="page-header-desc">Chọn vai trò của bạn để xem các bước thực hiện.</p>
        </div>
        <button type="button" onClick={() => window.print()} className="btn btn-outline shrink-0 no-print">
          <Printer className="w-4 h-4" /> In hoặc lưu PDF
        </button>
      </div>

      <nav aria-label="Mục lục hướng dẫn" className="flex flex-wrap gap-2 no-print">
        {USER_GUIDE.map(({ id, title }) => (
          <button key={id} type="button" onClick={() => scrollToSection(id)} className="btn btn-sm btn-outline">{title}</button>
        ))}
      </nav>

      <div className="stack-v">
        {USER_GUIDE.map(({ id, title, intro, tasks }) => (
          <section key={id} id={id} className="glass-panel space-y-4 scroll-mt-20">
            <div>
              <h3 className="section-title">{title}</h3>
              <p className="text-sm text-slate-500 mt-1">{intro}</p>
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {tasks.map(task => <GuideTask key={task.title} {...task} />)}
            </div>
          </section>
        ))}
      </div>

    </div>
  );
}
