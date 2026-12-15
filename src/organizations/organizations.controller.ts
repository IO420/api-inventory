import { Controller, Get, Param } from '@nestjs/common';
import { OrganizationsService } from './organizations.service';

@Controller('organizations')
export class OrganizationsController {
  constructor(private readonly organizationsService: OrganizationsService) {}

  @Get('public/:slug')
  getPublicBySlug(@Param('slug') slug: string) {
    return this.organizationsService.findBySlug(slug);
  }
}
