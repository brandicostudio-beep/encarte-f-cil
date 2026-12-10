import React, { useState, useEffect } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Settings,
  LayoutGrid,
  Cloud,
  CheckCircle2,
  FolderOpen,
  Loader2,
  Sliders,
  Globe,
} from "lucide-react";
import {
  getGlobalStudioSettings,
  saveGlobalStudioSettings,
  OFFICIAL_PALM_CESCOM_DRIVE_FOLDER_ID,
  OFFICIAL_PALM_CESCOM_DRIVE_FOLDER_URL,
  type GlobalStudioSettings,
} from "@/lib/unified-photo-resolver";

export interface GlobalSettingsModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onOpenGridConfig?: () => void;
  onConnectOptionalFolder?: () => void;
  localFolderStatus?: { connected: boolean; folderName?: string; photoCount: number };
  onSyncDrivePhotos?: () => void;
  isSyncingDrive?: boolean;
}

export const GlobalSettingsModal: React.FC<GlobalSettingsModalProps> = ({
  open,
  onOpenChange,
  onOpenGridConfig,
  onConnectOptionalFolder,
  localFolderStatus,
  onSyncDrivePhotos,
  isSyncingDrive = false,
}) => {
  const [settings, setSettings] = useState<GlobalStudioSettings>(() => getGlobalStudioSettings());
  const [savedFeedback, setSavedFeedback] = useState(false);

  useEffect(() => {
    if (open) {
      setSettings(getGlobalStudioSettings());
      setSavedFeedback(false);
    }
  }, [open]);

  const updateSettings = (patch: Partial<GlobalStudioSettings>) => {
    const next = saveGlobalStudioSettings(patch);
    setSettings(next);
    setSavedFeedback(true);
    setTimeout(() => setSavedFeedback(false), 1800);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl bg-neutral-900 border border-neutral-800 text-white p-6 shadow-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base font-bold text-white">
            <Settings className="h-4 w-4 text-amber-400" />
            Configurações Globais do Estúdio
          </DialogTitle>
          <DialogDescription className="text-xs text-neutral-400">
            Centralize as preferências de página, grade, rodapé e banco de fotos unificado (padrão Acompanhamento).
          </DialogDescription>
        </DialogHeader>

        <Tabs defaultValue="pagina" className="my-2">
          <TabsList className="bg-neutral-950 border border-neutral-800">
            <TabsTrigger
              value="pagina"
              className="text-xs data-[state=active]:bg-neutral-800 data-[state=active]:text-amber-300"
            >
              <LayoutGrid className="h-3.5 w-3.5 mr-1.5" />
              Página &amp; Grade
            </TabsTrigger>
            <TabsTrigger
              value="fotos"
              className="text-xs data-[state=active]:bg-neutral-800 data-[state=active]:text-amber-300"
            >
              <Cloud className="h-3.5 w-3.5 mr-1.5" />
              Banco de Fotos
            </TabsTrigger>
          </TabsList>

          {/* ABA 1: PÁGINA & GRADE */}
          <TabsContent value="pagina" className="space-y-4 pt-3">
            <div className="rounded-xl bg-neutral-950 border border-neutral-800 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs font-bold text-white">Grade Padrão dos Boxes</p>
                  <p className="text-[11px] text-neutral-400">
                    Padrão: {settings.defaultColumns} colunas × {settings.defaultRows} linhas ({settings.defaultItemsPerPage} boxes)
                  </p>
                </div>
                {onOpenGridConfig && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      onOpenChange(false);
                      onOpenGridConfig();
                    }}
                    className="h-8 bg-neutral-900 border-neutral-700 text-amber-300 hover:text-white text-xs"
                  >
                    <Sliders className="h-3.5 w-3.5 mr-1.5" />
                    Editor Visual da Grade
                  </Button>
                )}
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div className="space-y-1">
                  <Label className="text-[11px] text-neutral-400">Colunas</Label>
                  <Input
                    type="number"
                    min={1}
                    max={8}
                    value={settings.defaultColumns}
                    onChange={(e) => {
                      const cols = Math.max(1, Math.min(8, Number(e.target.value) || 4));
                      updateSettings({
                        defaultColumns: cols,
                        defaultItemsPerPage: cols * settings.defaultRows,
                      });
                    }}
                    className="h-8 bg-neutral-900 border-neutral-700 text-xs text-white"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px] text-neutral-400">Linhas</Label>
                  <Input
                    type="number"
                    min={1}
                    max={10}
                    value={settings.defaultRows}
                    onChange={(e) => {
                      const rows = Math.max(1, Math.min(10, Number(e.target.value) || 5));
                      updateSettings({
                        defaultRows: rows,
                        defaultItemsPerPage: settings.defaultColumns * rows,
                      });
                    }}
                    className="h-8 bg-neutral-900 border-neutral-700 text-xs text-white"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px] text-neutral-400">Escala Exportação</Label>
                  <select
                    value={settings.exportScale}
                    onChange={(e) => updateSettings({ exportScale: Number(e.target.value) || 2 })}
                    className="w-full h-8 rounded-md bg-neutral-900 border border-neutral-700 px-2 text-xs text-white"
                  >
                    <option value={1}>1x (1080×1920)</option>
                    <option value={2}>2x Retina (Padrão)</option>
                    <option value={3}>3x Ultra HD</option>
                  </select>
                </div>
              </div>
            </div>

            <div className="rounded-xl bg-neutral-950 border border-neutral-800 p-4 space-y-3">
              <p className="text-xs font-bold text-white">Dimensões &amp; Rodapé Padrão</p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <Label className="text-[11px] text-neutral-400">Formato da Arte</Label>
                  <div className="h-8 px-2.5 rounded-md bg-neutral-900 border border-neutral-800 flex items-center text-xs text-amber-300 font-mono">
                    Story {settings.canvasWidth}×{settings.canvasHeight}
                  </div>
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px] text-neutral-400">Cor do Rodapé</Label>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={settings.footerFontColor}
                      onChange={(e) => updateSettings({ footerFontColor: e.target.value })}
                      className="h-8 w-10 rounded bg-neutral-900 border border-neutral-700 cursor-pointer"
                    />
                    <span className="text-xs font-mono text-neutral-300">{settings.footerFontColor}</span>
                  </div>
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px] text-neutral-400">Fonte do Rodapé</Label>
                  <select
                    value={settings.footerFontFamily}
                    onChange={(e) => updateSettings({ footerFontFamily: e.target.value })}
                    className="w-full h-8 rounded-md bg-neutral-900 border border-neutral-700 px-2 text-xs text-white"
                  >
                    <option value="Inter, sans-serif">Inter (Padrão)</option>
                    <option value="Montserrat, sans-serif">Montserrat</option>
                    <option value="Impact, sans-serif">Impact / Condensada</option>
                  </select>
                </div>
              </div>
            </div>
          </TabsContent>

          {/* ABA 2: BANCO DE FOTOS UNIFICADO */}
          <TabsContent value="fotos" className="space-y-3 pt-3">
            {/* Prioridade 1: Servidor da Empresa */}
            <div className="rounded-xl bg-emerald-950/30 border border-emerald-700/60 p-4 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full bg-emerald-400 shrink-0" />
                  <p className="text-xs font-bold text-emerald-200">
                    1. Servidor da Empresa (Prioridade Máxima • Tempo Real)
                  </p>
                </div>
                <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                  Ativo
                </span>
              </div>
              <p className="text-[11px] font-mono text-emerald-100/90">
                \\10.248.22.8\Fotos_Palm
              </p>
              <p className="text-[11px] text-neutral-300">
                As fotos são puxadas automaticamente em tempo real do servidor da empresa. Quando você estiver fora da rede da empresa, o sistema usa o Google Drive como reserva.
              </p>
            </div>

            {/* Prioridade 2: Google Drive Palm Cescom (Reserva) */}
            <div className="rounded-xl bg-neutral-950 border border-neutral-800 p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full bg-blue-400 shrink-0" />
                  <div>
                    <p className="text-xs font-bold text-white">
                      2. Google Drive Oficial (Reserva fora da empresa)
                    </p>
                    <p className="text-[11px] text-neutral-400 font-mono">
                      ID: {OFFICIAL_PALM_CESCOM_DRIVE_FOLDER_ID}
                    </p>
                  </div>
                </div>
                {onSyncDrivePhotos && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={onSyncDrivePhotos}
                    disabled={isSyncingDrive}
                    className="h-7 bg-blue-950/60 border-blue-800 text-blue-200 hover:text-white text-xs"
                  >
                    {isSyncingDrive ? (
                      <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" />
                    ) : (
                      <Cloud className="h-3.5 w-3.5 mr-1" />
                    )}
                    Sincronizar Agora
                  </Button>
                )}
              </div>
              <Input
                type="url"
                value={settings.driveFolderUrl}
                onChange={(e) => updateSettings({ driveFolderUrl: e.target.value })}
                placeholder={OFFICIAL_PALM_CESCOM_DRIVE_FOLDER_URL}
                className="h-8 bg-neutral-900 border-neutral-700 text-[11px] font-mono text-neutral-200"
              />
              <label className="flex items-center gap-2 text-xs text-neutral-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.enableDriveFallback}
                  onChange={(e) => updateSettings({ enableDriveFallback: e.target.checked })}
                  className="accent-amber-500"
                />
                <span>Resolver fotos automaticamente pelo Google Drive Palm em segundo plano</span>
              </label>
            </div>

            {/* CDN Cescom AgileCDN */}
            <div className="rounded-xl bg-neutral-950 border border-neutral-800 p-4 space-y-2">
              <div className="flex items-center gap-2">
                <Globe className="h-4 w-4 text-amber-400" />
                <div>
                  <p className="text-xs font-bold text-white">3. CDN Cescom AgileCDN (Opcional)</p>
                  <p className="text-[11px] text-neutral-400 font-mono">
                    https://cescom.agilecdn.com.br/&#123;codigo&#125;_thumb_1.jpg
                  </p>
                </div>
              </div>
              <label className="flex items-center gap-2 text-xs text-neutral-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.enableCdnFallback}
                  onChange={(e) => updateSettings({ enableCdnFallback: e.target.checked })}
                  className="accent-amber-500"
                />
                <span>Usar AgileCDN automaticamente quando não houver foto no cache/Drive</span>
              </label>
            </div>

            {/* Pasta Local / Rede Opcional */}
            {onConnectOptionalFolder && (
              <div className="rounded-xl bg-neutral-950/70 border border-neutral-800 p-3 flex items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <p className="text-xs font-semibold text-neutral-200">
                    Pasta Local / Rede (Opcional)
                  </p>
                  <p className="text-[11px] text-neutral-400">
                    {localFolderStatus?.connected
                      ? `Conectada: ${localFolderStatus.folderName || "Pasta Local"} (${localFolderStatus.photoCount} fotos)`
                      : "Não obrigatória. Use apenas se quiser priorizar uma pasta específica do PC."}
                  </p>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={onConnectOptionalFolder}
                  className="h-8 bg-neutral-900 border border-neutral-700 text-neutral-300 hover:text-white text-xs shrink-0"
                  data-testid="btn-connect-photo-folder"
                >
                  <FolderOpen className="h-3.5 w-3.5 mr-1.5 text-amber-400" />
                  Mapear Pasta
                </Button>
              </div>
            )}
          </TabsContent>
        </Tabs>

        <DialogFooter className="border-t border-neutral-800 pt-3 flex items-center justify-between">
          <div className="text-xs text-emerald-400 flex items-center gap-1.5">
            {savedFeedback && (
              <>
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>Configurações salvas!</span>
              </>
            )}
          </div>
          <Button
            type="button"
            size="sm"
            onClick={() => onOpenChange(false)}
            className="bg-amber-500 hover:bg-amber-600 text-neutral-950 font-bold text-xs"
          >
            Concluir
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
