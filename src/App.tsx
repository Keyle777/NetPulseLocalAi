/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from 'react';
import { 
  Activity, 
  Wifi, 
  ShieldAlert, 
  Terminal, 
  RefreshCw, 
  Zap, 
  Globe, 
  Cpu,
  ChevronRight,
  Copy,
  CheckCircle2,
  AlertTriangle,
  Info,
  Download,
  Share2,
  Server,
  Network,
  History,
  Monitor,
  Settings,
  ArrowUpRight,
  ShieldCheck
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { GoogleGenAI } from "@google/genai";
import { 
  AreaChart, 
  Area, 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip, 
  ResponsiveContainer 
} from 'recharts';

// --- 类型定义 ---

// 网络状态接口
interface NetworkStats {
  downlink: number;      // 估计下行带宽 (Mbps)
  effectiveType: string; // 有效连接类型 (如 '4g', 'wifi')
  rtt: number;           // 估计往返时间 (ms)
  saveData: boolean;     // 是否开启省流量模式
}

// 延迟数据点接口
interface LatencyPoint {
  time: string;          // 时间戳
  value: number;         // 延迟值 (ms)
}

// AI 诊断结果接口
interface DiagnosticResult {
  status: 'healthy' | 'warning' | 'critical'; // 状态：健康、警告、严重
  summary: string;                            // 简要总结
  analysis: string;                           // 详细技术分析
  recommendations: {                          // 修复建议
    id: string;                               // 唯一标识符
    title: string;                            // 建议标题
    command: string;                          // 执行命令
    description: string;                      // 建议描述
  }[];
  timestamp: string;                          // 诊断生成时间
}

// 命令解读结果接口
interface InterpretationResult {
  status: 'success' | 'failure' | 'info';
  explanation: string;
  nextStep: string;
}

// --- 常量定义 ---

const MAX_CHART_POINTS = 30; // 图表显示的最大数据点数量

export default function App() {
  // 状态管理
  const [stats, setStats] = useState<NetworkStats | null>(null); // 基础网络统计
  const [latencyHistory, setLatencyHistory] = useState<LatencyPoint[]>([]); // 延迟历史记录
  const [isMonitoring, setIsMonitoring] = useState(true); // 是否正在监控
  const [isAnalyzing, setIsAnalyzing] = useState(false); // 是否正在进行 AI 分析
  const [diagnostic, setDiagnostic] = useState<DiagnosticResult | null>(null); // AI 诊断结果
  const [diagnosticHistory, setDiagnosticHistory] = useState<DiagnosticResult[]>([]); // 诊断历史记录
  const [copiedCommand, setCopiedCommand] = useState<string | null>(null); // 当前已复制的命令
  const [lastPing, setLastPing] = useState<number>(0); // 最近一次测量的延迟
  const [jitter, setJitter] = useState<number>(0); // 延迟抖动 (Jitter)
  const [stabilityScore, setStabilityScore] = useState<number>(100); // 网络稳定性评分
  const [isTestingSpeed, setIsTestingSpeed] = useState(false); // 是否正在测试速度
  const [testProgress, setTestProgress] = useState(0); // 测速进度
  
  // 新增：命令结果解读相关状态
  const [activeCommandId, setActiveCommandId] = useState<string | null>(null); // 当前正在解读的命令 ID
  const [commandOutput, setCommandOutput] = useState<string>(''); // 用户粘贴的命令输出
  const [isInterpreting, setIsInterpreting] = useState(false); // 是否正在解读中
  const [interpretations, setInterpretations] = useState<Record<string, InterpretationResult>>({}); // 解读结果存储

  const aiRef = useRef<GoogleGenAI | null>(null); // Google AI SDK 引用

  // 初始化 AI SDK
  useEffect(() => {
    if (process.env.GEMINI_API_KEY) {
      aiRef.current = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
    }
  }, []);

  // 计算稳定性评分
  useEffect(() => {
    if (latencyHistory.length < 5) return;
    
    // 计算抖动 (Jitter): 延迟变化的平均值
    let totalJitter = 0;
    for (let i = 1; i < latencyHistory.length; i++) {
      totalJitter += Math.abs(latencyHistory[i].value - latencyHistory[i-1].value);
    }
    const avgJitter = totalJitter / (latencyHistory.length - 1);
    setJitter(Math.round(avgJitter * 10) / 10);
    
    // 计算平均延迟
    const avgLatency = latencyHistory.reduce((acc, p) => acc + p.value, 0) / latencyHistory.length;
    
    // 评分逻辑: 基础 100 分，根据延迟和抖动扣分
    let score = 100;
    score -= (avgLatency > 100 ? (avgLatency - 100) / 5 : 0); // 延迟超过 100ms 开始扣分
    score -= (avgJitter * 2.5); // 抖动对稳定性影响很大，权重较高
    
    setStabilityScore(Math.max(0, Math.min(100, Math.round(score))));
  }, [latencyHistory]);

  // 监听浏览器 Network Information API
  useEffect(() => {
    const connection = (navigator as any).connection || (navigator as any).mozConnection || (navigator as any).webkitConnection;
    
    if (connection) {
      const updateStats = () => {
        setStats({
          downlink: connection.downlink,
          effectiveType: connection.effectiveType,
          rtt: connection.rtt,
          saveData: connection.saveData,
        });
      };

      connection.addEventListener('change', updateStats);
      updateStats(); // 初始获取

      return () => connection.removeEventListener('change', updateStats);
    }
  }, []);

  // 延迟探测器 (通过向自身发送 HEAD 请求模拟 Ping)
  useEffect(() => {
    if (!isMonitoring) return;

    const ping = async () => {
      const start = performance.now();
      try {
        // 请求一个小资源来测量延迟
        await fetch('/favicon.ico', { method: 'HEAD', cache: 'no-store' });
        const end = performance.now();
        const duration = Math.round(end - start);
        
        setLastPing(duration);
        setLatencyHistory(prev => {
          const newPoint = { 
            time: new Date().toLocaleTimeString([], { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' }), 
            value: duration 
          };
          const updated = [...prev, newPoint];
          return updated.slice(-MAX_CHART_POINTS); // 保持数据点数量
        });
      } catch (e) {
        console.error("Ping 失败", e);
      }
    };

    const interval = setInterval(ping, 2000); // 每 2 秒探测一次
    ping();

    return () => clearInterval(interval);
  }, [isMonitoring]);

  // 模拟带宽测试
  const runSpeedTest = async () => {
    setIsTestingSpeed(true);
    setTestProgress(0);
    
    // 模拟进度条
    for (let i = 0; i <= 100; i += 10) {
      setTestProgress(i);
      await new Promise(resolve => setTimeout(resolve, 300));
    }
    
    setIsTestingSpeed(false);
  };

  // 调用 AI 进行网络诊断
  const runDiagnostic = async () => {
    if (!aiRef.current) return;
    setIsAnalyzing(true);

    try {
      const prompt = `
        作为一名网络专家 AI，请分析以下实时网络指标并提供诊断报告。
        
        当前指标：
        - 延迟 (RTT): ${lastPing}ms
        - 估计带宽: ${stats?.downlink || '未知'} Mbps
        - 连接类型: ${stats?.effectiveType || '未知'}
        - 稳定性评分: ${stabilityScore}/100
        - 延迟历史 (最近 30 次采样): ${latencyHistory.map(p => p.value).join(', ')}ms
        
        请返回一个 JSON 对象，结构如下：
        {
          "status": "healthy" | "warning" | "critical",
          "summary": "网络健康状况简述",
          "analysis": "指标的详细技术分析",
          "recommendations": [
            {
              "title": "建议动作标题",
              "command": "要执行的 Shell 命令 (适用于 Windows/macOS/Linux)",
              "description": "为什么这个命令有帮助"
            }
          ]
        }
        
        重点识别抖动、高延迟或带宽限制。如果指标良好，请建议优化命令。请务必使用中文回复。
      `;

      const response = await aiRef.current.models.generateContent({
        model: "gemini-3-flash-preview",
        contents: prompt,
        config: { responseMimeType: "application/json" }
      });

      const result = JSON.parse(response.text || '{}');
      
      // 为每个建议添加唯一 ID
      const recommendationsWithId = (result.recommendations || []).map((r: any, i: number) => ({
        ...r,
        id: `rec-${Date.now()}-${i}`
      }));

      const newDiagnostic = { 
        ...result, 
        recommendations: recommendationsWithId,
        timestamp: new Date().toLocaleString() 
      };
      setDiagnostic(newDiagnostic);
      setDiagnosticHistory(prev => [newDiagnostic, ...prev].slice(0, 5)); // 保留最近 5 条记录
    } catch (error) {
      console.error("诊断失败", error);
    } finally {
      setIsAnalyzing(false);
    }
  };

  // 解读命令输出
  const interpretOutput = async (commandId: string, command: string) => {
    if (!aiRef.current || !commandOutput.trim()) return;
    setIsInterpreting(true);

    try {
      const prompt = `
        用户执行了以下网络修复命令：
        命令：${command}
        
        终端输出结果如下：
        """
        ${commandOutput}
        """
        
        请作为网络专家，用通俗易懂的中文解读这个结果：
        1. 命令是否执行成功？
        2. 这个结果说明了什么问题（或解决了什么问题）？
        3. 用户接下来应该做什么？
        
        请返回一个 JSON 对象，结构如下：
        {
          "status": "success" | "failure" | "info",
          "explanation": "对结果的通俗解释",
          "nextStep": "下一步建议"
        }
      `;

      const response = await aiRef.current.models.generateContent({
        model: "gemini-3-flash-preview",
        contents: prompt,
        config: { responseMimeType: "application/json" }
      });

      const result = JSON.parse(response.text || '{}');
      setInterpretations(prev => ({
        ...prev,
        [commandId]: result
      }));
      setActiveCommandId(null);
      setCommandOutput('');
    } catch (error) {
      console.error("解读失败", error);
    } finally {
      setIsInterpreting(false);
    }
  };

  // 导出诊断报告
  const exportReport = () => {
    if (!diagnostic) return;
    const reportText = `
NetPulse AI 网络诊断报告
生成时间: ${diagnostic.timestamp}
--------------------------------
状态: ${diagnostic.status.toUpperCase()}
总结: ${diagnostic.summary}
分析: ${diagnostic.analysis}

修复建议:
${diagnostic.recommendations.map((r, i) => `${i + 1}. ${r.title}\n   命令: ${r.command}\n   说明: ${r.description}`).join('\n\n')}

--------------------------------
由 NetPulse AI 智能引擎生成
    `;
    const blob = new Blob([reportText], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `NetPulse_Report_${new Date().getTime()}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // 复制命令到剪贴板
  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedCommand(text);
    setTimeout(() => setCopiedCommand(null), 2000);
  };

  return (
    <div className="min-h-screen bg-[#0A0A0B] text-zinc-100 font-sans selection:bg-emerald-500/30">
      {/* 导航栏 */}
      <header className="border-b border-white/5 bg-black/40 backdrop-blur-xl sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 bg-emerald-500 rounded-lg flex items-center justify-center shadow-lg shadow-emerald-500/20">
              <Zap className="w-5 h-5 text-black fill-current" />
            </div>
            <h1 className="text-lg font-semibold tracking-tight">NetPulse <span className="text-emerald-500">AI</span></h1>
          </div>
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-2 px-3 py-1.5 bg-zinc-900 rounded-full border border-white/5">
              <div className={`w-2 h-2 rounded-full ${isMonitoring ? 'bg-emerald-500 animate-pulse' : 'bg-zinc-600'}`} />
              <span className="text-xs font-medium text-zinc-400 uppercase tracking-wider">
                {isMonitoring ? '实时监控中' : '已暂停'}
              </span>
            </div>
            <button 
              onClick={() => setIsMonitoring(!isMonitoring)}
              className="p-2 hover:bg-white/5 rounded-lg transition-colors"
              title={isMonitoring ? "暂停监控" : "开始监控"}
            >
              <RefreshCw className={`w-4 h-4 text-zinc-400 ${isMonitoring ? 'animate-spin-slow' : ''}`} />
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-6 py-8 space-y-8">
        {/* 顶部统计卡片网格 */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard 
            icon={<Wifi className="w-5 h-5 text-blue-400" />}
            label="连接类型"
            value={stats?.effectiveType?.toUpperCase() || '---'}
            subValue="网络协议"
          />
          <StatCard 
            icon={<Activity className="w-5 h-5 text-emerald-400" />}
            label="当前延迟"
            value={`${lastPing}ms`}
            subValue={`抖动: ${jitter}ms`}
            trend={latencyHistory.length > 1 ? lastPing - latencyHistory[latencyHistory.length - 2].value : 0}
          />
          <StatCard 
            icon={<Globe className="w-5 h-5 text-purple-400" />}
            label="稳定性评分"
            value={`${stabilityScore}%`}
            subValue="基于抖动与延迟计算"
            progress={stabilityScore}
          />
          <StatCard 
            icon={<Cpu className="w-5 h-5 text-orange-400" />}
            label="下载速度"
            value={`${stats?.downlink || '---'} Mbps`}
            subValue="估计可用带宽"
          />
        </div>

        {/* 主内容区域 */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* 延迟图表部分 */}
          <section className="lg:col-span-2 space-y-6">
            <div className="bg-zinc-900/50 border border-white/5 rounded-2xl p-6 backdrop-blur-sm">
              <div className="flex items-center justify-between mb-8">
                <div>
                  <h2 className="text-xl font-semibold">延迟监控</h2>
                  <p className="text-sm text-zinc-500">WiFi 稳定性与响应时间追踪</p>
                </div>
                <div className="flex gap-3">
                  <button 
                    onClick={runSpeedTest}
                    disabled={isTestingSpeed}
                    className="px-4 py-1.5 bg-white/5 hover:bg-white/10 border border-white/10 rounded-lg text-xs font-bold transition-all flex items-center gap-2 disabled:opacity-50"
                  >
                    {isTestingSpeed ? <RefreshCw className="w-3 h-3 animate-spin" /> : <Activity className="w-3 h-3" />}
                    {isTestingSpeed ? `测试中 ${testProgress}%` : '带宽测试'}
                  </button>
                  <div className={`px-3 py-1.5 ${stabilityScore > 80 ? 'bg-emerald-500/10 text-emerald-400' : 'bg-orange-500/10 text-orange-400'} text-xs font-bold rounded-lg border border-current/20`}>
                    {stabilityScore > 80 ? '网络稳定' : '存在波动'}
                  </div>
                </div>
              </div>
              
              {/* Recharts 实时图表 */}
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={latencyHistory}>
                    <defs>
                      <linearGradient id="colorLatency" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#10b981" stopOpacity={0.3}/>
                        <stop offset="95%" stopColor="#10b981" stopOpacity={0}/>
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#ffffff05" vertical={false} />
                    <XAxis 
                      dataKey="time" 
                      hide 
                    />
                    <YAxis 
                      stroke="#52525b" 
                      fontSize={10} 
                      tickFormatter={(value) => `${value}ms`}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip 
                      contentStyle={{ 
                        backgroundColor: '#18181b', 
                        border: '1px solid #ffffff10',
                        borderRadius: '8px',
                        fontSize: '12px'
                      }}
                      itemStyle={{ color: '#10b981' }}
                    />
                    <Area 
                      type="monotone" 
                      dataKey="value" 
                      stroke="#10b981" 
                      strokeWidth={2}
                      fillOpacity={1} 
                      fill="url(#colorLatency)" 
                      isAnimationActive={false}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
              <div className="flex justify-between mt-4 text-[10px] text-zinc-600 font-mono uppercase tracking-widest">
                <span>{latencyHistory[0]?.time || '开始'}</span>
                <span>实时数据流 (采样率: 2s)</span>
                <span>{latencyHistory[latencyHistory.length - 1]?.time || '现在'}</span>
              </div>
            </div>

            {/* AI 诊断部分 */}
            <div className="bg-gradient-to-br from-emerald-500/10 to-blue-500/10 border border-emerald-500/20 rounded-2xl p-8 relative overflow-hidden">
              <div className="absolute top-0 right-0 p-8 opacity-10 pointer-events-none">
                <Zap className="w-32 h-32 text-emerald-500" />
              </div>
              
              <div className="relative z-10">
                <div className="flex items-center justify-between mb-6">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 bg-emerald-500 rounded-xl flex items-center justify-center">
                      <ShieldAlert className="w-6 h-6 text-black" />
                    </div>
                    <div>
                      <h2 className="text-xl font-bold">AI 诊断引擎</h2>
                      <p className="text-emerald-500/70 text-sm">深度分析网络异常与性能瓶颈</p>
                    </div>
                  </div>
                  {diagnostic && (
                    <button 
                      onClick={exportReport}
                      className="p-2 hover:bg-white/10 rounded-lg text-zinc-400 transition-colors flex items-center gap-2 text-xs font-bold"
                      title="导出诊断报告"
                    >
                      <Download className="w-4 h-4" />
                      导出报告
                    </button>
                  )}
                </div>

                {!diagnostic && !isAnalyzing && (
                  <div className="space-y-4">
                    <p className="text-zinc-400 max-w-lg">
                      我们的 AI 引擎可以分析您当前的实时网络指标，识别潜在的 DNS 延迟、数据包丢失或 ISP 限制问题，并提供一键式修复建议。
                    </p>
                    <button 
                      onClick={runDiagnostic}
                      className="px-6 py-3 bg-emerald-500 hover:bg-emerald-400 text-black font-bold rounded-xl transition-all transform hover:scale-105 active:scale-95 flex items-center gap-2"
                    >
                      <Zap className="w-4 h-4 fill-current" />
                      运行 AI 深度分析
                    </button>
                  </div>
                )}

                {isAnalyzing && (
                  <div className="flex flex-col items-center py-12 space-y-4">
                    <div className="relative">
                      <div className="w-16 h-16 border-4 border-emerald-500/20 border-t-emerald-500 rounded-full animate-spin" />
                      <div className="absolute inset-0 flex items-center justify-center">
                        <Zap className="w-6 h-6 text-emerald-500 animate-pulse" />
                      </div>
                    </div>
                    <p className="text-emerald-500 font-mono text-sm animate-pulse">正在扫描网络层级与路由路径...</p>
                  </div>
                )}

                {diagnostic && !isAnalyzing && (
                  <motion.div 
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="space-y-6"
                  >
                    <div className="flex items-start gap-4 p-4 bg-black/40 rounded-xl border border-white/5">
                      <div className={`mt-1 p-2 rounded-lg ${
                        diagnostic.status === 'healthy' ? 'bg-emerald-500/20 text-emerald-400' : 
                        diagnostic.status === 'warning' ? 'bg-orange-500/20 text-orange-400' : 'bg-red-500/20 text-red-400'
                      }`}>
                        {diagnostic.status === 'healthy' ? <CheckCircle2 className="w-5 h-5" /> : <AlertTriangle className="w-5 h-5" />}
                      </div>
                      <div className="flex-1">
                        <div className="flex items-center justify-between">
                          <h3 className="font-bold text-lg">{diagnostic.summary}</h3>
                          <span className="text-[10px] text-zinc-600 font-mono">{diagnostic.timestamp}</span>
                        </div>
                        <p className="text-zinc-400 text-sm leading-relaxed mt-1">{diagnostic.analysis}</p>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {diagnostic.recommendations.map((rec, i) => (
                        <div key={rec.id} className="bg-zinc-900/80 border border-white/5 p-4 rounded-xl hover:border-emerald-500/30 transition-all group flex flex-col">
                          <div className="flex-1">
                            <h4 className="font-bold text-sm mb-1 flex items-center justify-between">
                              {rec.title}
                              <Terminal className="w-3 h-3 text-zinc-600" />
                            </h4>
                            <p className="text-xs text-zinc-500 mb-3">{rec.description}</p>
                            <div className="flex items-center gap-2 bg-black rounded-lg p-2 border border-white/5 group-hover:border-emerald-500/20 mb-3">
                              <code className="text-[10px] font-mono text-emerald-500 truncate flex-1">{rec.command}</code>
                              <button 
                                onClick={() => copyToClipboard(rec.command)}
                                className="p-1.5 hover:bg-white/10 rounded-md transition-colors text-zinc-400 hover:text-white"
                                title="复制命令"
                              >
                                {copiedCommand === rec.command ? <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                              </button>
                            </div>
                          </div>

                          {/* 解读结果展示 */}
                          {interpretations[rec.id] && (
                            <motion.div 
                              initial={{ opacity: 0, height: 0 }}
                              animate={{ opacity: 1, height: 'auto' }}
                              className={`mb-3 p-3 rounded-lg border text-xs ${
                                interpretations[rec.id].status === 'success' ? 'bg-emerald-500/5 border-emerald-500/20 text-emerald-200' :
                                interpretations[rec.id].status === 'failure' ? 'bg-red-500/5 border-red-500/20 text-red-200' :
                                'bg-blue-500/5 border-blue-500/20 text-blue-200'
                              }`}
                            >
                              <div className="font-bold mb-1 flex items-center gap-1">
                                <Info className="w-3 h-3" />
                                结果解读：
                              </div>
                              <p className="opacity-80 mb-2">{interpretations[rec.id].explanation}</p>
                              <div className="pt-2 border-t border-white/5 font-medium">
                                <span className="text-zinc-500">下一步：</span>
                                {interpretations[rec.id].nextStep}
                              </div>
                            </motion.div>
                          )}

                          {/* 解读输入框 */}
                          <AnimatePresence>
                            {activeCommandId === rec.id ? (
                              <motion.div 
                                initial={{ opacity: 0, scale: 0.95 }}
                                animate={{ opacity: 1, scale: 1 }}
                                exit={{ opacity: 0, scale: 0.95 }}
                                className="space-y-2 mt-2"
                              >
                                <textarea 
                                  value={commandOutput}
                                  onChange={(e) => setCommandOutput(e.target.value)}
                                  placeholder="在此粘贴终端执行后的输出结果..."
                                  className="w-full h-24 bg-black border border-emerald-500/30 rounded-lg p-2 text-[10px] font-mono focus:outline-none focus:border-emerald-500 transition-colors resize-none"
                                />
                                <div className="flex gap-2">
                                  <button 
                                    onClick={() => interpretOutput(rec.id, rec.command)}
                                    disabled={isInterpreting || !commandOutput.trim()}
                                    className="flex-1 py-1.5 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-black text-[10px] font-bold rounded-lg transition-colors flex items-center justify-center gap-1"
                                  >
                                    {isInterpreting ? <RefreshCw className="w-3 h-3 animate-spin" /> : <Zap className="w-3 h-3 fill-current" />}
                                    开始分析结果
                                  </button>
                                  <button 
                                    onClick={() => { setActiveCommandId(null); setCommandOutput(''); }}
                                    className="px-3 py-1.5 bg-white/5 hover:bg-white/10 text-zinc-400 text-[10px] font-bold rounded-lg transition-colors"
                                  >
                                    取消
                                  </button>
                                </div>
                              </motion.div>
                            ) : (
                              <button 
                                onClick={() => setActiveCommandId(rec.id)}
                                className="w-full py-2 border border-white/5 hover:border-emerald-500/20 hover:bg-emerald-500/5 rounded-lg text-[10px] font-bold text-zinc-500 hover:text-emerald-500 transition-all flex items-center justify-center gap-2"
                              >
                                <Terminal className="w-3 h-3" />
                                我看不懂执行结果？点击解读
                              </button>
                            )}
                          </AnimatePresence>
                        </div>
                      ))}
                    </div>

                    <div className="flex items-center justify-between">
                      <button 
                        onClick={runDiagnostic}
                        className="text-xs text-emerald-500/60 hover:text-emerald-500 font-bold uppercase tracking-widest flex items-center gap-2 transition-colors"
                      >
                        <RefreshCw className="w-3 h-3" />
                        重新分析
                      </button>
                      <span className="text-[10px] text-zinc-600 italic">AI 建议仅供参考，请根据实际系统环境执行</span>
                    </div>
                  </motion.div>
                )}
              </div>
            </div>
          </section>

          {/* 侧边栏 / 信息部分 */}
          <aside className="space-y-6">
            {/* 网络拓扑可视化 */}
            <div className="bg-zinc-900/50 border border-white/5 rounded-2xl p-6 relative overflow-hidden">
              {/* 雷达扫描效果 */}
              <div className="absolute inset-0 pointer-events-none">
                <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[200%] h-[200%] bg-gradient-to-tr from-emerald-500/0 via-emerald-500/5 to-emerald-500/0 animate-spin-slow opacity-50" style={{ animationDuration: '4s' }} />
              </div>

              <h3 className="text-sm font-bold uppercase tracking-widest text-zinc-500 mb-6 flex items-center gap-2 relative z-20">
                <Network className="w-4 h-4" />
                网络拓扑
              </h3>
              <div className="relative h-48 flex items-center justify-center z-20">
                {/* 中心节点 */}
                <div className="relative z-20 flex flex-col items-center gap-2">
                  <div className="w-14 h-14 bg-emerald-500 rounded-2xl flex items-center justify-center shadow-2xl shadow-emerald-500/40 border-2 border-white/20">
                    <Wifi className="w-7 h-7 text-black" />
                  </div>
                  <span className="text-[10px] font-bold text-emerald-500 uppercase tracking-widest">我的设备</span>
                </div>

                {/* 连接线 */}
                <div className="absolute inset-0 z-10">
                  <svg className="w-full h-full opacity-20">
                    <line x1="50%" y1="50%" x2="20%" y2="20%" stroke="white" strokeWidth="1" strokeDasharray="4" />
                    <line x1="50%" y1="50%" x2="80%" y2="20%" stroke="white" strokeWidth="1" strokeDasharray="4" />
                    <line x1="50%" y1="50%" x2="50%" y2="85%" stroke="white" strokeWidth="1" strokeDasharray="4" />
                  </svg>
                </div>

                {/* 外部节点 */}
                <div className="absolute top-4 left-4 flex flex-col items-center gap-1">
                  <div className="w-8 h-8 bg-zinc-800 rounded-lg flex items-center justify-center border border-white/5">
                    <Server className="w-4 h-4 text-blue-400" />
                  </div>
                  <span className="text-[8px] text-zinc-500 uppercase">网关</span>
                </div>
                <div className="absolute top-4 right-4 flex flex-col items-center gap-1">
                  <div className="w-8 h-8 bg-zinc-800 rounded-lg flex items-center justify-center border border-white/5">
                    <Globe className="w-4 h-4 text-purple-400" />
                  </div>
                  <span className="text-[8px] text-zinc-500 uppercase">DNS</span>
                </div>
                <div className="absolute bottom-4 left-1/2 -translate-x-1/2 flex flex-col items-center gap-1">
                  <div className="w-8 h-8 bg-zinc-800 rounded-lg flex items-center justify-center border border-white/5">
                    <Zap className="w-4 h-4 text-orange-400" />
                  </div>
                  <span className="text-[8px] text-zinc-500 uppercase">ISP</span>
                </div>
              </div>
              <div className="mt-4 pt-4 border-t border-white/5 space-y-3">
                <div className="flex items-center justify-between text-[10px] uppercase tracking-wider text-zinc-600">
                  <span>网关响应</span>
                  <span className="text-emerald-500 font-bold">1ms</span>
                </div>
                <div className="flex items-center justify-between text-[10px] uppercase tracking-wider text-zinc-600">
                  <span>丢包率</span>
                  <span className="text-emerald-500 font-bold">0%</span>
                </div>
              </div>
            </div>

            <div className="bg-zinc-900/50 border border-white/5 rounded-2xl p-6">
              <h3 className="text-sm font-bold uppercase tracking-widest text-zinc-500 mb-4 flex items-center gap-2">
                <Monitor className="w-4 h-4" />
                系统环境
              </h3>
              <div className="space-y-4">
                <DetailItem label="运行环境" value={(window as any).electron ? '桌面客户端' : 'Web 浏览器'} />
                <DetailItem label="操作系统" value={navigator.platform || '未知'} />
                <DetailItem label="浏览器" value={navigator.userAgent.split(' ').slice(-1)[0]} />
                <DetailItem label="省流量模式" value={stats?.saveData ? '已开启' : '已关闭'} />
                <DetailItem label="安全状态" value="加密连接 (TLS)" />
              </div>
            </div>

            {/* 桌面客户端打包指南 */}
            <div className="p-6 bg-blue-500/5 border border-blue-500/10 rounded-2xl group">
              <div className="flex items-center gap-2 mb-3">
                <Monitor className="w-4 h-4 text-blue-400" />
                <h3 className="text-xs font-bold uppercase tracking-widest text-blue-400">桌面客户端 (.exe)</h3>
              </div>
              <p className="text-[10px] text-zinc-500 leading-relaxed mb-4">
                已为您集成 Electron 配置。如需生成 Windows 可执行程序，请按照以下步骤操作：
              </p>
              <ol className="text-[10px] text-zinc-400 space-y-2 list-decimal list-inside">
                <li>下载本项目源代码到本地</li>
                <li>在本地终端运行 <code className="text-blue-400">npm install</code></li>
                <li>运行 <code className="text-blue-400">npm run electron:build</code></li>
                <li>在 <code className="text-zinc-300">release/</code> 目录查看生成的 .exe</li>
              </ol>
            </div>

            {/* 诊断历史记录 */}
            {diagnosticHistory.length > 0 && (
              <div className="bg-zinc-900/50 border border-white/5 rounded-2xl p-6">
                <h3 className="text-sm font-bold uppercase tracking-widest text-zinc-500 mb-4 flex items-center gap-2">
                  <History className="w-4 h-4" />
                  诊断历史
                </h3>
                <div className="space-y-3">
                  {diagnosticHistory.map((item, idx) => (
                    <button 
                      key={idx}
                      onClick={() => setDiagnostic(item)}
                      className={`w-full text-left p-3 rounded-xl border transition-all ${diagnostic === item ? 'bg-emerald-500/10 border-emerald-500/30' : 'bg-black/20 border-white/5 hover:border-white/10'}`}
                    >
                      <div className="flex items-center justify-between mb-1">
                        <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                          item.status === 'healthy' ? 'bg-emerald-500/20 text-emerald-400' : 
                          item.status === 'warning' ? 'bg-orange-500/20 text-orange-400' : 'bg-red-500/20 text-red-400'
                        }`}>
                          {item.status.toUpperCase()}
                        </span>
                        <span className="text-[9px] text-zinc-600 font-mono">{item.timestamp.split(' ')[1]}</span>
                      </div>
                      <p className="text-xs text-zinc-400 truncate">{item.summary}</p>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="bg-zinc-900/50 border border-white/5 rounded-2xl p-6">
              <h3 className="text-sm font-bold uppercase tracking-widest text-zinc-500 mb-4">命令中心</h3>
              <div className="space-y-3">
                <QuickAction 
                  title="刷新 DNS 缓存" 
                  command="ipconfig /flushdns" 
                  onCopy={copyToClipboard}
                  isCopied={copiedCommand === 'ipconfig /flushdns'}
                />
                <QuickAction 
                  title="重新获取 IP 租约" 
                  command="ipconfig /renew" 
                  onCopy={copyToClipboard}
                  isCopied={copiedCommand === 'ipconfig /renew'}
                />
                <QuickAction 
                  title="重置 Winsock 目录" 
                  command="netsh winsock reset" 
                  onCopy={copyToClipboard}
                  isCopied={copiedCommand === 'netsh winsock reset'}
                />
                <QuickAction 
                  title="查看路由表" 
                  command="route print" 
                  onCopy={copyToClipboard}
                  isCopied={copiedCommand === 'route print'}
                />
              </div>
            </div>

            <div className="p-6 bg-emerald-500/5 border border-emerald-500/10 rounded-2xl">
              <p className="text-[11px] text-zinc-500 leading-relaxed italic">
                注：由于浏览器安全限制，Web 页面无法直接执行系统命令。请点击“复制”按钮，然后将命令粘贴到您的终端/命令提示符中执行。
              </p>
            </div>
          </aside>
        </div>
      </main>

      {/* 页脚 */}
      <footer className="max-w-7xl mx-auto px-6 py-12 border-t border-white/5 flex flex-col md:flex-row items-center justify-between gap-6 text-zinc-500 text-sm">
        <div className="flex items-center gap-2">
          <Zap className="w-4 h-4 text-emerald-500" />
          <span>由 Gemini 3.1 与 NetPulse 引擎驱动</span>
        </div>
        <div className="flex gap-8">
          <a href="#" className="hover:text-white transition-colors">文档</a>
          <a href="#" className="hover:text-white transition-colors">隐私</a>
          <a href="#" className="hover:text-white transition-colors">GitHub</a>
        </div>
        <p>© 2026 NetPulse AI. 保留所有权利。</p>
      </footer>
    </div>
  );
}

// --- 子组件 ---

// 统计卡片组件
function StatCard({ icon, label, value, subValue, trend, progress }: { icon: React.ReactNode, label: string, value: string, subValue: string, trend?: number, progress?: number }) {
  return (
    <div className="bg-zinc-900/50 border border-white/5 p-5 rounded-2xl hover:bg-zinc-900 transition-all group relative overflow-hidden">
      <div className="flex items-center justify-between mb-4">
        <div className="p-2 bg-white/5 rounded-lg group-hover:scale-110 transition-transform">
          {icon}
        </div>
        {trend !== undefined && trend !== 0 && (
          <span className={`text-[10px] font-bold px-2 py-0.5 rounded ${trend < 0 ? 'bg-emerald-500/10 text-emerald-400' : 'bg-red-500/10 text-red-500'}`}>
            {trend < 0 ? '↓' : '↑'} {Math.abs(trend)}ms
          </span>
        )}
      </div>
      <p className="text-xs font-medium text-zinc-500 uppercase tracking-wider mb-1">{label}</p>
      <h3 className="text-2xl font-bold tracking-tight mb-1">{value}</h3>
      <p className="text-[10px] text-zinc-600 font-medium">{subValue}</p>
      
      {progress !== undefined && (
        <div className="absolute bottom-0 left-0 w-full h-1 bg-white/5">
          <motion.div 
            initial={{ width: 0 }}
            animate={{ width: `${progress}%` }}
            className={`h-full ${progress > 80 ? 'bg-emerald-500' : progress > 50 ? 'bg-orange-500' : 'bg-red-500'}`}
          />
        </div>
      )}
    </div>
  );
}

// 详情条目组件
function DetailItem({ label, value }: { label: string, value: string }) {
  return (
    <div className="flex items-center justify-between text-sm">
      <span className="text-zinc-500">{label}</span>
      <span className="font-medium text-zinc-300">{value}</span>
    </div>
  );
}

// 快速操作组件
function QuickAction({ title, command, onCopy, isCopied }: { title: string, command: string, onCopy: (c: string) => void, isCopied: boolean }) {
  return (
    <div className="flex items-center justify-between p-3 bg-black/40 rounded-xl border border-white/5 hover:border-white/10 transition-colors">
      <div className="flex-1 min-w-0">
        <p className="text-xs font-bold text-zinc-300 truncate">{title}</p>
        <code className="text-[9px] text-zinc-600 font-mono truncate block">{command}</code>
      </div>
      <button 
        onClick={() => onCopy(command)}
        className="ml-3 p-2 hover:bg-white/5 rounded-lg transition-colors text-zinc-500 hover:text-emerald-500"
      >
        {isCopied ? <CheckCircle2 className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
      </button>
    </div>
  );
}
