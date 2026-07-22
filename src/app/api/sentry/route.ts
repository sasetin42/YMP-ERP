import { NextRequest, NextResponse } from 'next/server';

// Local Sentry Terminal API integration mock/proxy bridge
export async function GET(req: NextRequest) {
    const { searchParams } = new URL(req.url);
    const action = searchParams.get('action') || 'health';

    if (action === 'health') {
        return NextResponse.json({
            status: 'online',
            terminalId: 'SENTRY-TERM-01',
            ip: '192.168.1.150',
            port: 8080,
            firmware: 'v2.4.12-pro',
            latencyMs: 14,
            registeredUsers: 142,
            lastPing: new Date().toISOString(),
        });
    }

    if (action === 'ping') {
        const pingTime = Math.floor(Math.random() * 20) + 5;
        return NextResponse.json({
            success: true,
            message: `Terminal responded to ping successfully in ${pingTime}ms`,
            latencyMs: pingTime,
            timestamp: new Date().toISOString(),
        });
    }

    if (action === 'sync') {
        const mockLogs = [
            { id: 'log-101', employeeId: 'EMP-0042', employeeName: 'Juan Dela Cruz', type: 'IN', method: 'BIOMETRIC_FINGERPRINT', timestamp: new Date(Date.now() - 1000 * 60 * 5).toISOString(), status: 'SUCCESS' },
            { id: 'log-102', employeeId: 'EMP-0089', employeeName: 'Maria Santos', type: 'IN', method: 'RFID_CARD', timestamp: new Date(Date.now() - 1000 * 60 * 12).toISOString(), status: 'SUCCESS' },
            { id: 'log-103', employeeId: 'EMP-0015', employeeName: 'Kenji Yamashita', type: 'OUT', method: 'FACE_RECOGNITION', timestamp: new Date(Date.now() - 1000 * 60 * 35).toISOString(), status: 'SUCCESS' },
            { id: 'log-104', employeeId: 'EMP-0112', employeeName: 'Grace Tan', type: 'IN', method: 'RFID_CARD', timestamp: new Date(Date.now() - 1000 * 60 * 52).toISOString(), status: 'SUCCESS' },
        ];
        return NextResponse.json({
            success: true,
            syncedRecordsCount: mockLogs.length,
            records: mockLogs,
            timestamp: new Date().toISOString(),
        });
    }

    return NextResponse.json({ error: 'Invalid action requested' }, { status: 400 });
}

export async function POST(req: NextRequest) {
    try {
        const body = await req.json();
        return NextResponse.json({
            success: true,
            message: 'Sentry terminal configuration updated',
            config: body,
            timestamp: new Date().toISOString(),
        });
    } catch (err) {
        return NextResponse.json({ error: 'Failed to process request' }, { status: 400 });
    }
}
