import React, { useMemo, useRef, useState } from 'react';
import {
  CalendarPlus,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FileUp,
  Loader2,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { openCronogramaFile } from '../lib/openCronograma';
import type {
  Cronograma,
  CronogramaLesson,
  Lab,
  Sector,
  TimeSlot,
} from '../types';
import { formatBytes, formatDateShortPT } from '../utils/dateUtils';
import { ConfirmDialog } from './ConfirmDialog';
import { useToast } from './ToastProvider';

interface CronogramasModalProps {
  open: boolean;
  canEdit: boolean;
  actorName: string;
  initialCronogramaId?: string | null;
  sectors: Sector[];
  labs: Lab[];
  timeSlots: TimeSlot[];
  cronogramas: Cronograma[];
  lessons: CronogramaLesson[];
  onRefreshAll: () => Promise<void>;
  onScheduleLesson: (lesson: CronogramaLesson, cronograma: Cronograma) => void;
  onClose: () => void;
}

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB

export function CronogramasModal({
  open,
  canEdit,
  actorName,
  initialCronogramaId,
  sectors,
  labs,
  timeSlots,
  cronogramas,
  lessons,
  onRefreshAll,
  onScheduleLesson,
  onClose,
}: CronogramasModalProps) {
  const { showToast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [selectedId, setSelectedId] = useState<string | null>(initialCronogramaId || null);
  const [showNewForm, setShowNewForm] = useState(false);

  // Novo cronograma
  const [titulo, setTitulo] = useState('');
  const [sectorId, setSectorId] = useState(sectors[0]?.id || 'anatomia');
  const [disciplina, setDisciplina] = useState('');
  const [curso, setCurso] = useState('');
  const [professor, setProfessor] = useState('');
  const [turma, setTurma] = useState('');
  const [periodoAcademico, setPeriodoAcademico] = useState('');
  const [descricao, setDescricao] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);

  // Exclusão com opção de manter ou excluir agendamentos vinculados
  const [deleteTarget, setDeleteTarget] = useState<Cronograma | null>(null);
  const [deleteLinkedBookings, setDeleteLinkedBookings] = useState(false);
  const [openingFileId, setOpeningFileId] = useState<string | null>(null);

  React.useEffect(() => {
    if (open) {
      if (initialCronogramaId) {
        setSelectedId(initialCronogramaId);
        setShowNewForm(false);
      } else if (!selectedId && cronogramas[0]) {
        setSelectedId(cronogramas[0].id);
      }
    }
  }, [open, initialCronogramaId, cronogramas, selectedId]);

  const activeCronograma = useMemo(
    () => cronogramas.find((c) => c.id === selectedId) || null,
    [cronogramas, selectedId]
  );

  const activeLessons = useMemo(
    () =>
      activeCronograma
        ? lessons.filter((l) => l.cronograma_id === activeCronograma.id)
        : [],
    [activeCronograma, lessons]
  );

  const sectorMap = useMemo(() => new Map(sectors.map((s) => [s.id, s.nome])), [sectors]);
  const labMap = useMemo(() => new Map(labs.map((l) => [l.id, l.nome])), [labs]);
  const slotMap = useMemo(() => new Map(timeSlots.map((t) => [t.id, t.rotulo])), [timeSlots]);

  if (!open) return null;

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    if (f.size > MAX_UPLOAD_BYTES) {
      showToast('error', 'Arquivo muito grande', 'O tamanho máximo permitido é 10 MB.');
      e.target.value = '';
      return;
    }
    setFile(f);
    if (!titulo.trim()) {
      setTitulo(f.name.replace(/\.[^.]+$/, ''));
    }
  };

  const getContentType = (f: File) => {
    if (f.type && f.type !== 'application/octet-stream') return f.type;
    const name = f.name.toLowerCase();
    if (name.endsWith('.pdf')) return 'application/pdf';
    if (name.endsWith('.docx')) return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    if (name.endsWith('.doc')) return 'application/msword';
    if (name.endsWith('.xlsx')) return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    if (name.endsWith('.xls')) return 'application/vnd.ms-excel';
    if (name.endsWith('.csv')) return 'text/csv';
    if (name.endsWith('.txt')) return 'text/plain';
    return 'application/octet-stream';
  };

  const handleCreateCronograma = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase || !canEdit || !titulo.trim()) return;

    setUploading(true);
    let uploadedPath: string | null = null;
    try {
      if (file) {
        const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
        uploadedPath = `${sectorId}/${Date.now()}_${safeName}`;
        const { error: uploadErr } = await supabase.storage
          .from('cronogramas')
          .upload(uploadedPath, file, {
            contentType: getContentType(file),
            upsert: false,
          });
        if (uploadErr) throw new Error(uploadErr.message);
      }

      const { data: inserted, error: insertErr } = await supabase
        .from('cronogramas')
        .insert({
          titulo: titulo.trim(),
          sector_id: sectorId,
          disciplina: disciplina.trim(),
          curso: curso.trim(),
          professor: professor.trim(),
          turma: turma.trim(),
          periodo_academico: periodoAcademico.trim(),
          descricao: descricao.trim(),
          arquivo_path: uploadedPath,
          arquivo_nome: file?.name || null,
          arquivo_tipo: file ? getContentType(file) : null,
          arquivo_tamanho: file?.size || null,
          updated_by: actorName,
        })
        .select('*')
        .single();

      if (insertErr) {
        if (uploadedPath) {
          await supabase.storage.from('cronogramas').remove([uploadedPath]);
        }
        throw new Error(insertErr.message);
      }

      setTitulo('');
      setDisciplina('');
      setCurso('');
      setProfessor('');
      setTurma('');
      setPeriodoAcademico('');
      setDescricao('');
      setFile(null);
      setShowNewForm(false);
      await onRefreshAll();
      setSelectedId((inserted as Cronograma).id);
      showToast('success', 'Cronograma salvo no banco');
    } catch (err) {
      showToast('error', 'Erro ao enviar cronograma', err instanceof Error ? err.message : '');
    } finally {
      setUploading(false);
    }
  };

  const handleOpenSignedFile = async (crono: Cronograma, download = false) => {
    setOpeningFileId(crono.id);
    try {
      await openCronogramaFile(supabase, crono, download);
    } finally {
      setOpeningFileId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!supabase || !deleteTarget) return;
    try {
      const { data, error } = await supabase.rpc('delete_cronograma_with_options', {
        p_cronograma_id: deleteTarget.id,
        p_delete_bookings: deleteLinkedBookings,
      });
      if (error) throw new Error(error.message);

      const result = data as { arquivo_path?: string | null; deleted_bookings?: number };
      if (result?.arquivo_path) {
        try {
          await supabase.storage.from('cronogramas').remove([result.arquivo_path]);
        } catch (e) {
          // ignore if already deleted
        }
      }

      setSelectedId(null);
      await onRefreshAll();
      showToast(
        'success',
        'Cronograma excluído',
        deleteLinkedBookings
          ? `${result.deleted_bookings ?? 0} agendamento(s) vinculados também removidos.`
          : 'Agendamentos vinculados foram preservados na grade.'
      );
    } catch (err) {
      showToast('error', 'Erro ao excluir cronograma', err instanceof Error ? err.message : '');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-3 sm:p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
    >
      <div className="flex max-h-[92vh] w-full max-w-5xl flex-col rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <FileSpreadsheet className="h-5 w-5 text-slate-800" />
            <div>
              <h2 className="text-lg font-bold text-slate-900">Banco de Cronogramas</h2>
              <p className="text-xs text-slate-500">
                Arquivos armazenados no Supabase Storage (até 10 MB) com abertura por link
                assinado.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {canEdit && (
              <button
                type="button"
                onClick={() => setShowNewForm((v) => !v)}
                className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 text-xs font-semibold text-white hover:bg-slate-800"
              >
                <Plus className="h-4 w-4" />
                {showNewForm ? 'Ver lista' : 'Enviar arquivo'}
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar"
              className="flex h-10 w-10 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-hidden grid grid-cols-1 md:grid-cols-12">
          {/* Lista lateral */}
          <aside className="md:col-span-4 border-b md:border-b-0 md:border-r border-slate-200 overflow-y-auto bg-slate-50/70 p-3 space-y-2 max-h-60 md:max-h-none">
            {cronogramas.length === 0 ? (
              <div className="p-4 text-center text-xs text-slate-500">
                Nenhum cronograma salvo ainda.
              </div>
            ) : (
              cronogramas.map((c) => {
                const isSelected = c.id === activeCronograma?.id && !showNewForm;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      setShowNewForm(false);
                      setSelectedId(c.id);
                    }}
                    className={`w-full rounded-lg border p-3 text-left transition-colors ${
                      isSelected
                        ? 'border-slate-900 bg-white'
                        : 'border-slate-200 bg-white/70 hover:bg-white'
                    }`}
                  >
                    <p className="text-xs font-bold text-slate-900 line-clamp-2">{c.titulo}</p>
                    <p className="mt-1 text-[11px] text-slate-500">
                      {sectorMap.get(c.sector_id) || c.sector_id}
                      {c.turma ? ` · ${c.turma}` : ''}
                    </p>
                    {c.arquivo_nome && (
                      <p className="mt-1 truncate font-mono text-[10px] text-blue-700">
                        {c.arquivo_nome}
                      </p>
                    )}
                  </button>
                );
              })
            )}
          </aside>

          {/* Conteúdo principal */}
          <div className="md:col-span-8 overflow-y-auto p-5">
            {showNewForm ? (
              <form onSubmit={handleCreateCronograma} className="space-y-4">
                <h3 className="text-base font-bold text-slate-900">
                  Novo Cronograma no Banco (Storage + PostgreSQL)
                </h3>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">Título</label>
                    <input
                      type="text"
                      required
                      value={titulo}
                      onChange={(e) => setTitulo(e.target.value)}
                      placeholder="Ex.: Anatomia Humana I - MED 1A"
                      className="mt-1 w-full min-h-[44px] rounded-lg border border-slate-300 px-3 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">Setor</label>
                    <select
                      value={sectorId}
                      onChange={(e) => setSectorId(e.target.value)}
                      className="mt-1 w-full min-h-[44px] rounded-lg border border-slate-300 bg-white px-3 text-sm"
                    >
                      {sectors.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.nome}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="text"
                    value={disciplina}
                    onChange={(e) => setDisciplina(e.target.value)}
                    placeholder="Disciplina"
                    className="min-h-[44px] rounded-lg border border-slate-300 px-3 text-sm"
                  />
                  <input
                    type="text"
                    value={professor}
                    onChange={(e) => setProfessor(e.target.value)}
                    placeholder="Professor(a)"
                    className="min-h-[44px] rounded-lg border border-slate-300 px-3 text-sm"
                  />
                  <input
                    type="text"
                    value={curso}
                    onChange={(e) => setCurso(e.target.value)}
                    placeholder="Curso"
                    className="min-h-[44px] rounded-lg border border-slate-300 px-3 text-sm"
                  />
                  <input
                    type="text"
                    value={turma}
                    onChange={(e) => setTurma(e.target.value)}
                    placeholder="Turma"
                    className="min-h-[44px] rounded-lg border border-slate-300 px-3 text-sm"
                  />
                </div>

                <input
                  type="text"
                  value={periodoAcademico}
                  onChange={(e) => setPeriodoAcademico(e.target.value)}
                  placeholder="Período acadêmico (ex.: 2026.2)"
                  className="w-full min-h-[44px] rounded-lg border border-slate-300 px-3 text-sm"
                />

                <textarea
                  rows={2}
                  value={descricao}
                  onChange={(e) => setDescricao(e.target.value)}
                  placeholder="Descrição ou observações do cronograma"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />

                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Arquivo (PDF, Word, Excel, CSV — máx. 10 MB)
                  </label>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".pdf,.doc,.docx,.xls,.xlsx,.csv,.txt"
                    onChange={handleFileChange}
                    className="mt-1.5 block w-full text-xs text-slate-600 file:mr-3 file:rounded-lg file:border file:border-slate-300 file:bg-slate-50 file:px-3 file:py-2 file:text-xs file:font-semibold file:text-slate-800 hover:file:bg-slate-100"
                  />
                  {file && (
                    <p className="mt-1 text-xs text-emerald-700 font-medium">
                      Selecionado: {file.name} ({formatBytes(file.size)})
                    </p>
                  )}
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowNewForm(false)}
                    className="min-h-[44px] rounded-lg border border-slate-200 px-4 text-sm font-semibold text-slate-700"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={uploading}
                    className="min-h-[44px] inline-flex items-center gap-2 rounded-lg bg-slate-900 px-5 text-sm font-semibold text-white disabled:opacity-60"
                  >
                    {uploading ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Enviando...
                      </>
                    ) : (
                      <>
                        <FileUp className="h-4 w-4" />
                        Salvar Cronograma
                      </>
                    )}
                  </button>
                </div>
              </form>
            ) : activeCronograma ? (
              <div className="space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
                  <div>
                    <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                      {sectorMap.get(activeCronograma.sector_id) || activeCronograma.sector_id}
                    </span>
                    <h3 className="mt-0.5 text-lg font-bold text-slate-900">
                      {activeCronograma.titulo}
                    </h3>
                    <p className="mt-1 text-xs text-slate-600">
                      {[
                        activeCronograma.disciplina,
                        activeCronograma.professor,
                        activeCronograma.curso,
                        activeCronograma.turma,
                        activeCronograma.periodo_academico,
                      ]
                        .filter(Boolean)
                        .join(' · ') || 'Sem metadados adicionais'}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {activeCronograma.arquivo_path && (
                      <>
                        <button
                          type="button"
                          disabled={openingFileId === activeCronograma.id}
                          onClick={() => void handleOpenSignedFile(activeCronograma, false)}
                          className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 text-xs font-semibold text-white hover:bg-slate-800"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                          Abrir arquivo
                        </button>
                        <button
                          type="button"
                          disabled={openingFileId === activeCronograma.id}
                          onClick={() => void handleOpenSignedFile(activeCronograma, true)}
                          className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          <Download className="h-3.5 w-3.5" />
                          Baixar
                        </button>
                      </>
                    )}
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => {
                          setDeleteLinkedBookings(false);
                          setDeleteTarget(activeCronograma);
                        }}
                        className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Excluir
                      </button>
                    )}
                  </div>
                </div>

                {activeCronograma.arquivo_nome && (
                  <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-700">
                    Arquivo anexado: <strong>{activeCronograma.arquivo_nome}</strong> (
                    {formatBytes(activeCronograma.arquivo_tamanho)})
                  </div>
                )}

                {activeCronograma.descricao && (
                  <p className="text-sm text-slate-700 leading-relaxed">
                    {activeCronograma.descricao}
                  </p>
                )}

                <div>
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                    Aulas registradas no cronograma ({activeLessons.length})
                  </h4>
                  {activeLessons.length === 0 ? (
                    <p className="mt-2 rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs text-slate-500">
                      Nenhuma aula estruturada vinculada a este arquivo. Utilize a Importação
                      Inteligente com Gemini para extrair e agendar aulas em lote.
                    </p>
                  ) : (
                    <div className="mt-2 divide-y divide-slate-100 rounded-xl border border-slate-200">
                      {activeLessons.map((lesson) => (
                        <div
                          key={lesson.id}
                          className="flex flex-wrap items-center justify-between gap-3 p-3 text-xs"
                        >
                          <div className="min-w-0 flex-1">
                            <p className="font-bold text-slate-900">
                              Aula {lesson.ordem} · {lesson.tema || 'Sem tema'}
                            </p>
                            <p className="mt-0.5 text-slate-600 tabular-nums">
                              {lesson.data ? formatDateShortPT(lesson.data) : 'Sem data'}
                              {lesson.slot_id ? ` · ${slotMap.get(lesson.slot_id) || ''}` : ''}
                              {lesson.lab_id ? ` · ${labMap.get(lesson.lab_id) || ''}` : ''}
                              {lesson.professor ? ` · ${lesson.professor}` : ''}
                            </p>
                          </div>
                          {canEdit && (
                            <button
                              type="button"
                              onClick={() => onScheduleLesson(lesson, activeCronograma)}
                              className="min-h-[34px] inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                            >
                              <CalendarPlus className="h-3.5 w-3.5" />
                              {lesson.booking_id ? 'Ver na grade' : 'Agendar'}
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="py-12 text-center text-sm text-slate-500">
                Selecione um cronograma à esquerda ou envie um novo arquivo.
              </div>
            )}
          </div>
        </div>
      </div>

      {deleteTarget && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/60 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6">
            <h3 className="text-base font-bold text-slate-900">Excluir cronograma?</h3>
            <p className="mt-1 text-sm text-slate-600">
              Você está prestes a excluir <strong>{deleteTarget.titulo}</strong> e seu arquivo no
              Storage.
            </p>
            <label className="mt-4 flex items-start gap-2.5 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={deleteLinkedBookings}
                onChange={(e) => setDeleteLinkedBookings(e.target.checked)}
                className="mt-0.5"
              />
              <span>
                <strong>Também excluir</strong> os agendamentos da grade vinculados a este
                cronograma (se desmarcado, os agendamentos permanecem na grade).
              </span>
            </label>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="min-h-[44px] rounded-lg border border-slate-200 px-4 text-sm font-semibold text-slate-700"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={async () => {
                  await handleConfirmDelete();
                  setDeleteTarget(null);
                }}
                className="min-h-[44px] rounded-lg bg-rose-600 px-4 text-sm font-semibold text-white hover:bg-rose-700"
              >
                Excluir cronograma
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={false}
        title=""
        description=""
        onConfirm={() => {}}
        onClose={() => {}}
      />
    </div>
  );
}
