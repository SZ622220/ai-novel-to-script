export default function Home() {
  return (
    <main className="shell">
      <section className="hero">
        <div>
          <p className="eyebrow">Novel to Screenplay</p>
          <h1>AI 小说转剧本工具</h1>
          <p className="intro">
            面向小说作者的剧本改编辅助工具，目标是把 3 个章节以上的小说文本转换为可编辑的 YAML 剧本初稿。
          </p>
        </div>
      </section>

      <section className="workspace" aria-label="剧本创作工作区">
        <div className="panel">
          <h2>小说输入</h2>
          <textarea
            aria-label="小说文本"
            placeholder="后续将支持粘贴小说全文和上传 TXT 文件。"
            rows={12}
          />
        </div>

        <div className="panel">
          <h2>剧本输出</h2>
          <div className="placeholder">
            <strong>YAML 剧本预览</strong>
            <span>后续 PR 将接入章节拆分、AI 转换、Schema 校验和分场预览。</span>
          </div>
        </div>
      </section>
    </main>
  );
}
