import React from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import Login from './app/page';
import { LayoutApp } from '@/components/LayoutApp';
import Monitor from './app/monitor/page';
import Caixas from './app/caixas/page';
import Mesas from './app/mesas/page';

/** Uma rota por tela */
export const App: React.FC = () => (
  <Routes>
    <Route path="/" element={<Login />} />
    <Route element={<LayoutApp />}>
      <Route path="/monitor" element={<Monitor />} />
      <Route path="/caixas" element={<Caixas />} />
      <Route path="/mesas" element={<Mesas />} />
    </Route>
    <Route path="*" element={<Navigate to="/" replace />} />
  </Routes>
);
