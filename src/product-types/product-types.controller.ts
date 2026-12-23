import { Body, Controller, Get, Param, ParseIntPipe, Patch, Post, UseGuards } from '@nestjs/common';
import { ProductTypesService } from './product-types.service';
import { CreateProductTypeDto } from './dto/create-product-type.dto';
import { JwtAuthGuard } from '@/operations/jwt-auth.guard';
import { UpdateProductTypeActiveDto } from './dto/update-product-type.dto';

@Controller('product-types')
export class ProductTypesController {
  constructor(private readonly productTypesService: ProductTypesService) {}

  @UseGuards(JwtAuthGuard)
  @Get()
  findAll() {
    return this.productTypesService.findAll();
  }

  @UseGuards(JwtAuthGuard)
  @Post()
  create(@Body() createProductDto: CreateProductTypeDto) {
    return this.productTypesService.create(createProductDto);
  }

  @UseGuards(JwtAuthGuard)
  @Patch(':id/active')
  updateActive(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateProductTypeActiveDto,
  ) {
    return this.productTypesService.setActive(id, dto.active);
  }
}
