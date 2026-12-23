import { Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell, ImageRun, WidthType, AlignmentType, HeadingLevel, ShadingType, BorderStyle } from "docx";
import { saveAs } from "file-saver";
import { resolvePhotoBase64 } from "./agendaReportsService.js";

function base64ToUint8Array(base64String) {
  if (!base64String) return new Uint8Array(0);
  const parts = base64String.split(',');
  const base64Data = parts.length > 1 ? parts[1] : parts[0];
  const binaryString = window.atob(base64Data);
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes;
}

export const generateSSTWordReport = async (rawData) => {
  // Resolve fotos vindas do Supabase Storage (URL/storagePath) para base64 antes de embutir no Word
  const resolvedActions = Array.isArray(rawData.actions)
    ? await Promise.all(
        rawData.actions.map(async (action) => ({
          ...action,
          photos: Array.isArray(action.photos)
            ? await Promise.all(
                action.photos.map(async (photo) => {
                  const base64 = await resolvePhotoBase64(photo);
                  return { ...photo, base64 };
                })
              )
            : [],
        }))
      )
    : [];
  const data = { ...rawData, actions: resolvedActions };

  const children = [];

  // Title section
  children.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      children: [
        new TextRun({
          text: "SISTEMA DE GESTÃO DE SEGURANÇA NO TRABALHO - SGST",
          bold: true,
          size: 24, // 12pt
        }),
      ],
      spacing: { after: 200 }
    })
  );

  children.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      children: [
        new TextRun({
          text: `TÍTULO: ${data.reportTitle || 'RELATÓRIO DE AÇÕES DE SST'}`,
          bold: true,
          size: 20, // 10pt
        }),
      ],
      spacing: { after: 400 }
    })
  );

  // Info Table
  const infoTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: {
        top: { style: BorderStyle.SINGLE, size: 1 },
        bottom: { style: BorderStyle.SINGLE, size: 1 },
        left: { style: BorderStyle.SINGLE, size: 1 },
        right: { style: BorderStyle.SINGLE, size: 1 },
        insideHorizontal: { style: BorderStyle.SINGLE, size: 1 },
        insideVertical: { style: BorderStyle.SINGLE, size: 1 },
    },
    rows: [
      new TableRow({
        children: [
          new TableCell({
            children: [new Paragraph({ text: `Relatório nº: ${data.reportNumber || '001/' + new Date().getFullYear()}` })],
            margins: { top: 100, bottom: 100, left: 100, right: 100 },
          }),
          new TableCell({
            children: [new Paragraph({ text: `Data: ${data.date}`, alignment: AlignmentType.RIGHT })],
            margins: { top: 100, bottom: 100, left: 100, right: 100 },
          }),
        ],
      }),
      new TableRow({
        children: [
          new TableCell({
            children: [new Paragraph({ children: [new TextRun({ text: `Empresa: ${data.companyName}`, bold: true })] })],
            columnSpan: 2,
            margins: { top: 100, bottom: 100, left: 100, right: 100 },
          }),
        ],
      }),
      new TableRow({
        children: [
          new TableCell({
            children: [new Paragraph({ text: `Local: ${data.siteName || ''}` })],
            columnSpan: 2,
            margins: { top: 100, bottom: 100, left: 100, right: 100 },
          }),
        ],
      }),
    ],
  });

  children.push(infoTable);
  children.push(new Paragraph({ spacing: { after: 400 } }));

  // Actions
  if (data.actions && data.actions.length > 0) {
    data.actions.forEach((action, actionIndex) => {
      // Action Table
      const actionTableRows = [];
      if (action.actionText && action.actionText.trim()) {
          actionTableRows.push(
            new TableRow({
              children: [
                new TableCell({
                  children: [new Paragraph({ text: `Ação: ${action.actionText}` })],
                  margins: { top: 100, bottom: 100, left: 100, right: 100 },
                }),
              ],
            })
          );
      }
      if (action.justificationText && action.justificationText.trim()) {
          actionTableRows.push(
            new TableRow({
              children: [
                new TableCell({
                  children: [new Paragraph({ text: `Justificativa da ação: ${action.justificationText}` })],
                  margins: { top: 100, bottom: 100, left: 100, right: 100 },
                }),
              ],
            })
          );
      }
      
      // Irregularities Header + List
      if (action.irregularities && action.irregularities.trim()) {
        actionTableRows.push(
          new TableRow({
            children: [
              new TableCell({
                children: [new Paragraph({ children: [new TextRun({ text: "Irregularidades apontadas:", bold: true })] })],
                shading: { fill: "F0F0F0", type: ShadingType.CLEAR },
                margins: { top: 100, bottom: 100, left: 100, right: 100 },
              }),
            ],
          })
        );

        const irregularities = action.irregularities.split('\n');
        const listItems = irregularities.map(item => new Paragraph({ text: `• ${item.trim()}` }));
        if (listItems.length > 0 && listItems[0].text !== '• ') {
          actionTableRows.push(
            new TableRow({
              children: [
                new TableCell({
                  children: listItems,
                  margins: { top: 100, bottom: 100, left: 100, right: 100 },
                }),
              ],
            })
          );
        }
      }

      // Photos
      if (action.photos && action.photos.length > 0) {
        const maxCols = action.photos.length > 2 ? 3 : 2;
        const photoTableRows = [];
        
        for (let i = 0; i < action.photos.length; i += maxCols) {
            const cellsImages = [];
            const cellsDesc = [];
            let hasAnyDesc = false;
            for (let j = 0; j < maxCols; j++) {
                const photo = action.photos[i + j];
                if (photo && photo.base64) {
                    try {
                        const uint8Data = base64ToUint8Array(photo.base64);
                        // Definir tamanho da imagem com base na proporção, limitando a 200x150
                        let renderW = 200;
                        let renderH = 150;
                        
                        if (photo.width && photo.height) {
                            const ratio = photo.width / photo.height;
                            if (ratio > (200 / 150)) { // mais larga
                                renderW = 200;
                                renderH = 200 / ratio;
                            } else { // mais alta
                                renderH = 150;
                                renderW = 150 * ratio;
                            }
                        }

                        cellsImages.push(new TableCell({
                            children: [
                                new Paragraph({
                                    alignment: AlignmentType.CENTER,
                                    children: [
                                        new ImageRun({
                                            data: uint8Data,
                                            transformation: {
                                                width: renderW,
                                                height: renderH,
                                            },
                                        })
                                    ]
                                })
                            ],
                            margins: { top: 100, bottom: 100, left: 100, right: 100 },
                        }));
                        cellsDesc.push(new TableCell({
                            children: [new Paragraph({ text: photo.description || ' ', alignment: AlignmentType.CENTER })],
                            margins: { top: 100, bottom: 100, left: 100, right: 100 },
                        }));
                        if (photo.description && photo.description.trim()) hasAnyDesc = true;
                    } catch (e) {
                        console.error(e);
                        cellsImages.push(new TableCell({ children: [new Paragraph({ text: "Erro na imagem" })] }));
                        cellsDesc.push(new TableCell({ children: [new Paragraph({ text: " " })] }));
                    }
                } else {
                    cellsImages.push(new TableCell({ children: [new Paragraph({ text: " " })] }));
                    cellsDesc.push(new TableCell({ children: [new Paragraph({ text: " " })] }));
                }
            }
            photoTableRows.push(new TableRow({ children: cellsImages }));
            if (hasAnyDesc) {
                photoTableRows.push(new TableRow({ children: cellsDesc }));
            }
        }

        actionTableRows.push(
            new TableRow({
                children: [
                    new TableCell({
                        children: [
                            new Table({
                                width: { size: 100, type: WidthType.PERCENTAGE },
                                borders: {
                                    top: { style: BorderStyle.NONE, size: 0 },
                                    bottom: { style: BorderStyle.NONE, size: 0 },
                                    left: { style: BorderStyle.NONE, size: 0 },
                                    right: { style: BorderStyle.NONE, size: 0 },
                                    insideHorizontal: { style: BorderStyle.NONE, size: 0 },
                                    insideVertical: { style: BorderStyle.NONE, size: 0 },
                                },
                                rows: photoTableRows
                            })
                        ],
                        margins: { top: 100, bottom: 100, left: 100, right: 100 },
                    })
                ]
            })
        );
      }

      // Recommendations Header + List
      if (action.recommendations && action.recommendations.trim()) {
        actionTableRows.push(
          new TableRow({
            children: [
              new TableCell({
                children: [new Paragraph({ children: [new TextRun({ text: "Ação recomendada:", bold: true })] })],
                shading: { fill: "F0F0F0", type: ShadingType.CLEAR },
                margins: { top: 100, bottom: 100, left: 100, right: 100 },
              }),
            ],
          })
        );

        const recs = action.recommendations.split('\n');
        const listItems = recs.map(item => new Paragraph({ text: `• ${item.trim()}` }));
        if (listItems.length > 0 && listItems[0].text !== '• ') {
          actionTableRows.push(
            new TableRow({
              children: [
                new TableCell({
                  children: listItems,
                  margins: { top: 100, bottom: 100, left: 100, right: 100 },
                }),
              ],
            })
          );
        }
      }

      if (actionTableRows.length > 0) {
        const actionTable = new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          borders: {
              top: { style: BorderStyle.SINGLE, size: 1 },
              bottom: { style: BorderStyle.SINGLE, size: 1 },
              left: { style: BorderStyle.SINGLE, size: 1 },
              right: { style: BorderStyle.SINGLE, size: 1 },
              insideHorizontal: { style: BorderStyle.SINGLE, size: 1 },
              insideVertical: { style: BorderStyle.SINGLE, size: 1 },
          },
          rows: actionTableRows,
        });

        children.push(actionTable);
        children.push(new Paragraph({ spacing: { after: 400 } }));
      }
    });
  }

  // Observações
  if (data.observation && data.observation.trim()) {
    children.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        borders: {
            top: { style: BorderStyle.SINGLE, size: 1 },
            bottom: { style: BorderStyle.SINGLE, size: 1 },
            left: { style: BorderStyle.SINGLE, size: 1 },
            right: { style: BorderStyle.SINGLE, size: 1 },
            insideHorizontal: { style: BorderStyle.SINGLE, size: 1 },
            insideVertical: { style: BorderStyle.SINGLE, size: 1 },
        },
        rows: [
          new TableRow({
            children: [
              new TableCell({
                margins: { top: 150, bottom: 150, left: 150, right: 150 },
                children: [
                  new Paragraph({
                    children: [new TextRun({ text: "Observações:\n" + data.observation, bold: true })],
                  })
                ]
              })
            ]
          })
        ]
      })
    );
    children.push(new Paragraph({ spacing: { after: 400 } }));
  }

  // Signature
  children.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      children: [
        new TextRun({ text: "________________________________________________" })
      ],
      spacing: { before: 800 }
    })
  );
  children.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      children: [
        new TextRun({ text: data.technicianName?.toUpperCase() || 'PROFISSIONAL RESPONSÁVEL', bold: true })
      ]
    })
  );
  const roleText = (data.technicianRole || '').trim();
  if (roleText) {
    children.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        children: [
          new TextRun({ text: roleText, size: 18 }) // 9pt
        ]
      })
    );
  }
  const registerLines = String(data.technicianRegister || '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
  registerLines.forEach((line) => {
    children.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        children: [
          new TextRun({ text: line, size: 18 })
        ]
      })
    );
  });

  const doc = new Document({
    sections: [
      {
        properties: {},
        children: children,
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  saveAs(blob, `Relatorio_${data.reportTitle || 'SST'}_${data.companyName}_${data.date.replace(/\//g, '-')}.docx`);
};
