import { useDocumentPdf } from "../lib/use-document-pdf";
import { PdfPreview } from "./PdfPreview";
import type { Branding, DocumentRecord, Job, Technician } from "../../shared/types";

/** Preview that shows the actual generated PDF (PDF.js), never an HTML redraw. */
export function DocumentPdfPreview(props: {
  document: DocumentRecord;
  branding: Branding;
  job?: Job | null;
  technicians?: Technician[];
}) {
  const { blob } = useDocumentPdf(props.document, props.branding, props.job, props.technicians ?? []);
  return <PdfPreview blob={blob} />;
}