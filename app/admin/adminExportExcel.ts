import ExcelJS from 'exceljs';
import type {
    BloodTestExport,
    IPDExport,
    UserExport,
} from './adminExportPdf';
import type {
    QuestionnaireExportMeta,
    QuestionnaireExportRow,
} from '@/lib/quiz/questionnaireExportRows';

type ExportValue = string | number | boolean | Date | null;

interface ExportColumn {
    header: string;
    key: string;
    width: number;
    numFmt?: string;
}

function cap(value: string): string {
    return value.replace(/_/g, ' ').replace(/\b\w/g, (character) => character.toUpperCase());
}

function date(value: string | null | undefined): Date | null {
    if (!value) return null;
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
}

async function downloadWorkbook(
    sheetName: string,
    columns: ExportColumn[],
    rows: Record<string, ExportValue>[],
    filePrefix: string,
): Promise<void> {
    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'Uveraa Admin Dashboard';
    workbook.created = new Date();

    const worksheet = workbook.addWorksheet(sheetName, {
        views: [{ state: 'frozen', ySplit: 1 }],
    });
    worksheet.columns = columns;
    worksheet.addRows(rows);
    worksheet.autoFilter = {
        from: { row: 1, column: 1 },
        to: { row: Math.max(1, worksheet.rowCount), column: columns.length },
    };

    const header = worksheet.getRow(1);
    header.height = 24;
    header.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    header.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FF0D9488' },
    };
    header.alignment = { vertical: 'middle' };

    worksheet.eachRow((row, rowNumber) => {
        if (rowNumber > 1 && rowNumber % 2 === 1) {
            row.fill = {
                type: 'pattern',
                pattern: 'solid',
                fgColor: { argb: 'FFF8FAFC' },
            };
        }
        row.alignment = { vertical: 'top', wrapText: true };
    });

    columns.forEach((column, index) => {
        if (column.numFmt) worksheet.getColumn(index + 1).numFmt = column.numFmt;
    });

    const buffer = await workbook.xlsx.writeBuffer();
    const blob = new Blob([buffer], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `${filePrefix}-${new Date().toISOString().slice(0, 10)}.xlsx`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
}

export async function exportUsersExcel(users: UserExport[]): Promise<void> {
    await downloadWorkbook('Users', [
        { header: 'Name', key: 'name', width: 28 },
        { header: 'Phone', key: 'phone', width: 18 },
        { header: 'Age', key: 'age', width: 9 },
        { header: 'Gender', key: 'gender', width: 14 },
        { header: 'Onboarded', key: 'onboarded', width: 13 },
        { header: 'Quiz Completed', key: 'quizCompleted', width: 16 },
        { header: 'Q Stuck At', key: 'qStuckAt', width: 32 },
        { header: 'Order Status', key: 'orderStatus', width: 18 },
        { header: 'Order Amount', key: 'orderAmount', width: 16, numFmt: '₹#,##0.00' },
        { header: 'Blood Test Status', key: 'bloodStatus', width: 20 },
        { header: 'Blood Report Type', key: 'bloodReportType', width: 20 },
        { header: 'IPD Status', key: 'ipdStatus', width: 18 },
        { header: 'Journey Status', key: 'journeyStatus', width: 24 },
        { header: 'Joined', key: 'joined', width: 15, numFmt: 'dd-mmm-yyyy' },
    ], users.map((user) => ({
        name: user.name,
        phone: user.phoneNumber,
        age: user.age,
        gender: user.gender ? cap(user.gender) : null,
        onboarded: user.hasCompletedOnboarding ? 'Yes' : 'No',
        quizCompleted: user.hasCompletedQuiz ? 'Yes' : 'No',
        qStuckAt: user.stuckQuestionnaireLabel || null,
        orderStatus: user.latestOrder ? cap(user.latestOrder.status) : null,
        orderAmount: user.latestOrder?.amount ?? null,
        bloodStatus: user.latestBloodReport ? cap(user.latestBloodReport.status) : null,
        bloodReportType: user.latestBloodReport ? cap(user.latestBloodReport.reportType) : null,
        ipdStatus: user.latestIPD ? cap(user.latestIPD.state) : null,
        journeyStatus: user.journeyStatusLabel || (user.journeyStatus ? cap(user.journeyStatus) : null),
        joined: date(user.createdAt),
    })), 'users');
}

export async function exportBloodTestsExcel(reports: BloodTestExport[]): Promise<void> {
    await downloadWorkbook('Blood Tests', [
        { header: 'User', key: 'user', width: 28 },
        { header: 'Phone', key: 'phone', width: 18 },
        { header: 'Report Type', key: 'reportType', width: 18 },
        { header: 'Payment Type', key: 'paymentType', width: 18 },
        { header: 'Status', key: 'status', width: 20 },
        { header: 'Collection Address', key: 'collectionAddress', width: 40 },
        { header: 'Requested Date', key: 'requestedDate', width: 16, numFmt: 'dd-mmm-yyyy' },
        { header: 'Requested Time', key: 'requestedTime', width: 16 },
        { header: 'Appointment', key: 'appointment', width: 16, numFmt: 'dd-mmm-yyyy' },
        { header: 'Sample Collected', key: 'sampleCollected', width: 19, numFmt: 'dd-mmm-yyyy hh:mm' },
        { header: 'Completed', key: 'completed', width: 19, numFmt: 'dd-mmm-yyyy hh:mm' },
        { header: 'Created', key: 'created', width: 19, numFmt: 'dd-mmm-yyyy hh:mm' },
    ], reports.map((report) => ({
        user: report.userName,
        phone: report.userPhone,
        reportType: cap(report.reportType),
        paymentType: report.paymentType ? cap(report.paymentType) : null,
        status: cap(report.status),
        collectionAddress: report.collectionAddress,
        requestedDate: date(report.requestedDate),
        requestedTime: report.requestedTime,
        appointment: date(report.appointmentDate),
        sampleCollected: date(report.sampleCollectedAt),
        completed: date(report.completedAt),
        created: date(report.createdAt),
    })), 'blood-tests');
}

export async function exportIPDsExcel(ipds: IPDExport[]): Promise<void> {
    await downloadWorkbook('IPDs', [
        { header: 'User', key: 'user', width: 28 },
        { header: 'Phone', key: 'phone', width: 18 },
        { header: 'Version', key: 'version', width: 10 },
        { header: 'State', key: 'state', width: 20 },
        { header: 'Journey Status', key: 'journeyStatus', width: 26 },
        { header: 'Report Type', key: 'reportType', width: 18 },
        { header: 'Admin Approved', key: 'adminApproved', width: 17 },
        { header: 'Created', key: 'created', width: 19, numFmt: 'dd-mmm-yyyy hh:mm' },
    ], ipds.map((ipd) => ({
        user: ipd.userName,
        phone: ipd.userPhone,
        version: ipd.version,
        state: cap(ipd.state),
        journeyStatus: ipd.journeyStatusLabel || (ipd.journeyStatus ? cap(ipd.journeyStatus) : null),
        reportType: cap(ipd.reportType),
        adminApproved: ipd.adminApproved ? 'Yes' : 'No',
        created: date(ipd.createdAt),
    })), 'ipds');
}

export async function exportQuestionnaireExcel(
    rows: QuestionnaireExportRow[],
    meta: QuestionnaireExportMeta,
): Promise<void> {
    const safeName = meta.userName
        .replace(/[^a-zA-Z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .toLowerCase() || 'user';
    await downloadWorkbook(
        'Questionnaire',
        [
            { header: 'Source', key: 'source', width: 14 },
            { header: 'Section', key: 'section', width: 28 },
            { header: 'Question ID', key: 'questionId', width: 28 },
            { header: 'Question', key: 'question', width: 48 },
            { header: 'Answer', key: 'answer', width: 48 },
        ],
        rows.map((row) => ({
            source: row.source,
            section: row.section,
            questionId: row.questionId,
            question: row.question,
            answer: row.answer,
        })),
        `questionnaire-${safeName}`,
    );
}
