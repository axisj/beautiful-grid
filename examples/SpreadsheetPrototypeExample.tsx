import { useRef, useState } from 'react';
import { BGridSheet } from './spreadsheet-prototype/BGridSheet';
import { createDocument, parseDocument } from './spreadsheet-prototype/document';
import { isEn, t } from './i18n';

export default function SpreadsheetPrototypeExample() {
  const [document, setDocument] = useState(createDocument);
  const [readOnly, setReadOnly] = useState(false);
  const [failSave, setFailSave] = useState(false);
  const [status, setStatus] = useState(
    t('수정 내용은 이 페이지의 메모리에만 있습니다.', 'Changes stay in this page’s memory until you download JSON.'),
  );
  const file = useRef<HTMLInputElement>(null);
  function download() {
    if (failSave) {
      setStatus(
        t(
          '저장 실패를 재현했습니다. 문서와 수식은 그대로 남아 있습니다.',
          'Simulated save failure. Your document and formulas are preserved.',
        ),
      );
      return;
    }
    const url = URL.createObjectURL(new Blob([JSON.stringify(document, null, 2)], { type: 'application/json' }));
    const link = window.document.createElement('a');
    link.href = url;
    link.download = 'bgrid-sheet-experiment.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setStatus(
      t(
        'JSON 다운로드를 요청했습니다. 파일을 다시 열어 수식 복원을 확인하세요.',
        'JSON download requested. Reopen the file to check formula restoration.',
      ),
    );
  }
  return (
    <div className='sheet-example'>
      <div className='sheet-example-banner'>
        <strong>{t('BGridSheet 사용성 실험', 'BGridSheet usability experiment')}</strong>
        <p>
          {t(
            'API 행 데이터용 BGrid와 별도로, 셀·수식을 문서로 관리하는 작은 실험입니다. 아직 npm 공개 API가 아닙니다.',
            'A small document-based sheet experiment alongside the API-oriented BGrid. This is not yet a published npm API.',
          )}
        </p>
      </div>
      <div className='sheet-example-controls'>
        <button type='button' onClick={download}>
          {t('JSON 다운로드', 'Download JSON')}
        </button>
        <button type='button' onClick={() => file.current?.click()}>
          {t('JSON 열기', 'Open JSON')}
        </button>
        <input
          ref={file}
          type='file'
          accept='.json,application/json'
          aria-label={t('시트 JSON 파일', 'Sheet JSON file')}
          hidden
          onChange={async event => {
            const input = event.currentTarget,
              selected = input.files?.[0];
            if (!selected) return;
            try {
              if (selected.size > 1_000_000) throw new Error('Document exceeds 1 MB');
              const loaded = parseDocument(await selected.text());
              setDocument(loaded);
              setStatus(
                t(
                  '문서를 복원했습니다. 계산 결과는 저장하지 않고 다시 계산합니다.',
                  'Document restored. Results are recalculated, never loaded from a saved cache.',
                ),
              );
            } catch (cause) {
              setStatus(
                `${t(
                  '문서를 열지 못했습니다. 현재 문서는 유지됩니다.',
                  'Could not open file. Current document preserved.',
                )} ${String(cause)}`,
              );
            }
            input.value = '';
          }}
        />
        <button
          type='button'
          onClick={() => {
            setDocument(createDocument());
            setStatus(t('새 실험 문서를 열었습니다.', 'Opened a new experiment document.'));
          }}
        >
          {t('새 문서', 'New document')}
        </button>
        <label>
          <input type='checkbox' checked={readOnly} onChange={event => setReadOnly(event.target.checked)} />
          {t('읽기 전용', 'Read only')}
        </label>
        <label>
          <input type='checkbox' checked={failSave} onChange={event => setFailSave(event.target.checked)} />
          {t('저장 실패 재현', 'Simulate save failure')}
        </label>
      </div>
      <p className='sheet-example-note' role='status'>
        {status}
      </p>
      <BGridSheet document={document} onChange={setDocument} readOnly={readOnly} locale={isEn ? 'en' : 'ko'} />
      <div className='sheet-example-tasks'>
        <div>
          <strong>{t('1. 범위 선택', '1. Pick a range')}</strong>
          <code>D1 =SUM(A1:B3)</code>
          <p>
            {t(
              'D1에서 = 입력 → SUM 선택 → A1부터 B3까지 드래그 → ) → Enter. 결과 210.',
              'Type = in D1 → choose SUM → drag A1 through B3 → ) → Enter. Result: 210.',
            )}
          </p>
        </div>
        <div>
          <strong>{t('2. 행 간 계산', '2. Calculate across rows')}</strong>
          <code>D2 =AVERAGE(C1:C3)</code>
          <code>D3 =IF(D1&gt;200,D1*0.1,0)</code>
          <p>
            {t(
              'A2를 35로 바꾸면 C2는 75, D1은 215, D3은 21.5로 갱신됩니다.',
              'Change A2 to 35: C2 becomes 75, D1 becomes 215, and D3 becomes 21.5.',
            )}
          </p>
        </div>
        <div>
          <strong>{t('3. 복사와 복원', '3. Copy and restore')}</strong>
          <code>F1 =A1+$E$1</code>
          <p>
            {t(
              'F1을 복사해 F2에 붙이면 =A2+$E$1. JSON을 다운로드하고 새 문서에서 다시 여세요.',
              'Copy F1 into F2 to get =A2+$E$1. Download JSON, create a new document, and reopen it.',
            )}
          </p>
        </div>
      </div>
      <p className='sheet-example-note'>
        {t(
          '100행 × 12열 · SUM / AVERAGE / IF · 같은 시트 내 복사 · 값만 붙여넣기 모드 + Ctrl/Cmd+V · 정렬·필터·행열 추가·XLSX는 실험 범위 밖입니다.',
          '100 rows × 12 columns · SUM / AVERAGE / IF · Copy within this sheet · Paste values only mode + Ctrl/Cmd+V · Sort, filter, structural edits, and XLSX are outside this experiment.',
        )}
      </p>
    </div>
  );
}
