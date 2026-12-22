import { NextResponse } from 'next/server';
import { getCpsLai1HumanReviewScenario, getCpsLai1HumanReviewScenarios } from '../../../../../services/governance/cpsLai1HumanReviewExperiment.mjs';
import { createExperimentalHumanReviewRepository } from '../../../../../services/governance/experimentalHumanReviewStore.mjs';

const headers = { 'Cache-Control': 'no-store' };
const repository = () => createExperimentalHumanReviewRepository();
const response = (body, status = 200) => NextResponse.json(body, { status, headers });
const failure = (error) => response({ ok: false, error: error.message, details: error.details }, error.status || 500);

export async function GET() {
  try {
    const scenarios = await getCpsLai1HumanReviewScenarios();
    const reviews = repository().list();
    return response({ ok: true, experimentId: 'human-in-the-loop-v1', scenarios: scenarios.map((scenario) => ({
      ...scenario,
      reviews: reviews.filter((review) => review.scenarioId === scenario.scenarioId),
    })) });
  } catch (error) {
    return failure(error);
  }
}

export async function POST(request) {
  try {
    const input = await request.json();
    const scenario = await getCpsLai1HumanReviewScenario(input?.scenarioId);
    const result = await repository().register({ scenario, input });
    return response({ ok: true, ...result }, result.created ? 201 : 200);
  } catch (error) {
    return failure(error);
  }
}
